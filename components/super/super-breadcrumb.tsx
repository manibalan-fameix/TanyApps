"use client"

import { usePathname } from "next/navigation"

import { PageInfo } from "@/components/admin/page-info"
import { useScreenTitle } from "@/components/app/screen-title"
import { superTitleFor } from "@/components/super/nav-config"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { copy } from "@/lib/copy"

export function SuperBreadcrumb() {
  const pathname = usePathname()
  const title = superTitleFor(pathname)
  const own = useScreenTitle(pathname)
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem className="hidden md:block">
          <span className="text-muted-foreground">
            {copy.brand.name} super admin
          </span>
        </BreadcrumbItem>
        <BreadcrumbSeparator className="hidden md:block" />
        <BreadcrumbItem>
          <BreadcrumbPage>{title}</BreadcrumbPage>
          {own?.info ? <div className="md:hidden"><PageInfo title={own.title} text={own.info} /></div> : null}
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  )
}
