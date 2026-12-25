import Link from "next/link"
import { DishCard } from "./dish-card"
import { DISH_GRID, StorePage } from "./ui"
import { buttonVariants } from "@/components/ui/button"
import type { Storefront } from "@/lib/restaurant/storefront-data"

export function PilotCatalogue({store, title, path}: {store: Storefront; title: string; path: string}) {
  return <StorePage>
    <h1 className="mb-4 text-3xl font-semibold">{title}</h1>
    <div className={DISH_GRID}>{store.dishes.map(dish => <DishCard key={dish.id} dish={dish} canOrder={store.canOrder} />)}</div>
    {store.nextCursor && <Link className={buttonVariants({variant:"outline"})} href={path+"?after="+store.nextCursor}>Next products</Link>}
  </StorePage>
}
