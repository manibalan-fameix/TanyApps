package tally

import (
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf16"
	"unicode/utf8"
)

// Node is a loosely parsed XML element. Tally's answers vary between versions and companies (extra wrappers, lists that are
// sometimes missing), so the code below reads them as a tree and looks things up by name instead of fixed structs.
type Node struct {
	Name     string
	Attrs    map[string]string
	Text     string
	Children []*Node
}

// Child is the first direct child with this name (upper case, as Tally writes them), or nil.
func (n *Node) Child(name string) *Node {
	if n == nil {
		return nil
	}
	for _, c := range n.Children {
		if c.Name == name {
			return c
		}
	}
	return nil
}

// All is every direct child with this name.
func (n *Node) All(name string) []*Node {
	if n == nil {
		return nil
	}
	var out []*Node
	for _, c := range n.Children {
		if c.Name == name {
			out = append(out, c)
		}
	}
	return out
}

// Find is every element with this name anywhere below n, in document order.
func (n *Node) Find(name string) []*Node {
	var out []*Node
	var walk func(*Node)
	walk = func(x *Node) {
		for _, c := range x.Children {
			if c.Name == name {
				out = append(out, c)
			}
			walk(c)
		}
	}
	if n != nil {
		walk(n)
	}
	return out
}

// Str is the trimmed text of a direct child, or "".
func (n *Node) Str(name string) string {
	if c := n.Child(name); c != nil {
		return strings.TrimSpace(c.Text)
	}
	return ""
}

// Attr is an attribute value, or "".
func (n *Node) Attr(name string) string {
	if n == nil {
		return ""
	}
	return n.Attrs[name]
}

// Tally sometimes writes character references XML 1.0 forbids (&#4; in old company names), which stop Go's decoder.
var badCharRef = regexp.MustCompile(`&#(?:x0*[0-8bBcCeEfF]|x0*1[0-9a-fA-F]|0*[0-8]|0*1[1-2]|0*1[4-9]|0*2[0-9]|0*3[01]);`)

// Parse reads a Tally answer: UTF-8, or UTF-16 with a byte-order mark (older Tally versions), into a tree.
func Parse(body []byte) (*Node, error) {
	body = toUTF8(body)
	body = badCharRef.ReplaceAll(body, nil)
	dec := xml.NewDecoder(bytes.NewReader(body))
	dec.Strict = false
	dec.CharsetReader = func(_ string, r io.Reader) (io.Reader, error) { return r, nil }
	root := &Node{Name: "#root"}
	stack := []*Node{root}
	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, err
		}
		switch t := tok.(type) {
		case xml.StartElement:
			n := &Node{Name: strings.ToUpper(t.Name.Local), Attrs: map[string]string{}}
			for _, a := range t.Attr {
				n.Attrs[strings.ToUpper(a.Name.Local)] = a.Value
			}
			parent := stack[len(stack)-1]
			parent.Children = append(parent.Children, n)
			stack = append(stack, n)
		case xml.EndElement:
			if len(stack) > 1 {
				stack = stack[:len(stack)-1]
			}
		case xml.CharData:
			stack[len(stack)-1].Text += string(t)
		}
	}
	return root, nil
}

func toUTF8(b []byte) []byte {
	if len(b) >= 2 && b[0] == 0xFF && b[1] == 0xFE {
		return decode16(b[2:], func(lo, hi byte) uint16 { return uint16(lo) | uint16(hi)<<8 })
	}
	if len(b) >= 2 && b[0] == 0xFE && b[1] == 0xFF {
		return decode16(b[2:], func(hi, lo byte) uint16 { return uint16(lo) | uint16(hi)<<8 })
	}
	return bytes.TrimPrefix(b, []byte{0xEF, 0xBB, 0xBF})
}

func decode16(b []byte, pair func(a, b byte) uint16) []byte {
	units := make([]uint16, 0, len(b)/2)
	for i := 0; i+1 < len(b); i += 2 {
		units = append(units, pair(b[i], b[i+1]))
	}
	return []byte(string(utf16.Decode(units)))
}

// esc makes text safe inside an XML element or attribute.
// esc escapes text for Tally's XML. Tally reads the request as its own code page whatever charset the request names, so
// anything past ASCII (a "·", a Tamil name) goes as a character reference, which every Tally reads the same way.
func esc(s string) string {
	var b strings.Builder
	_ = xml.EscapeText(&b, []byte(s))
	out := b.String()
	for i := 0; i < len(out); i++ {
		if out[i] >= utf8.RuneSelf {
			var r strings.Builder
			for _, c := range out {
				if c < utf8.RuneSelf {
					r.WriteRune(c)
				} else {
					r.WriteString("&#" + strconv.Itoa(int(c)) + ";")
				}
			}
			return r.String()
		}
	}
	return out
}
