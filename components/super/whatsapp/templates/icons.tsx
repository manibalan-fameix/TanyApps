// The icons the team's screens use, under their names, drawn with Hugeicons (Tany's only icon set).
import {
  AlertCircleIcon,
  ArrowDown02Icon,
  ArrowLeft01Icon,
  ArrowUp02Icon,
  Attachment01Icon,
  BotIcon,
  InboxIcon,
  Location01Icon,
  Search01Icon,
  SentIcon,
  TickDouble02Icon,
  UserIcon,
  Megaphone01Icon,
  Message01Icon,
  WorkflowSquare01Icon,
  MailReply01Icon,
  UserMultiple02Icon,
  Restaurant01Icon,
  RotateLeft01Icon,
  Tick02Icon,
  ArrowRight01Icon,
  ArrowTurnBackwardIcon,
  Call02Icon,
  Cancel01Icon,
  Delete02Icon,
  LayoutTable01Icon,
  LinkSquare02Icon,
  Loading03Icon,
  PlusSignIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

const icon = (glyph: IconSvgElement) =>
  function Icon({ className }: { className?: string; "aria-hidden"?: boolean | "true" }) {
    return <HugeiconsIcon icon={glyph} strokeWidth={2} className={className} aria-hidden="true" />
  }

export const AlertCircle = icon(AlertCircleIcon)
export const ArrowLeft = icon(ArrowLeft01Icon)
export const ChevronRight = icon(ArrowRight01Icon)
export const CornerUpLeft = icon(ArrowTurnBackwardIcon)
export const ExternalLink = icon(LinkSquare02Icon)
export const LayoutTemplate = icon(LayoutTable01Icon)
export const LoaderCircle = icon(Loading03Icon)
export const Phone = icon(Call02Icon)
export const Plus = icon(PlusSignIcon)
export const RefreshCw = icon(RefreshIcon)
export const Trash2 = icon(Delete02Icon)
export const X = icon(Cancel01Icon)
export const ArrowDown = icon(ArrowDown02Icon)
export const ArrowUp = icon(ArrowUp02Icon)
export const Check = icon(Tick02Icon)
export const MessageCircle = icon(Message01Icon)
export const RotateCcw = icon(RotateLeft01Icon)
export const UtensilsCrossed = icon(Restaurant01Icon)
export const Bot = icon(BotIcon)
export const CheckCheck = icon(TickDouble02Icon)
export const Inbox = icon(InboxIcon)
export const MapPin = icon(Location01Icon)
export const Paperclip = icon(Attachment01Icon)
export const Search = icon(Search01Icon)
export const Send = icon(SentIcon)
export const UserRound = icon(UserIcon)
export const Megaphone = icon(Megaphone01Icon)
export const MessageSquareReply = icon(MailReply01Icon)
export const Users = icon(UserMultiple02Icon)
export const Workflow = icon(WorkflowSquare01Icon)
