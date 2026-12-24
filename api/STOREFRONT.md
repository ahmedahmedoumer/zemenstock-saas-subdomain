# Storefront API

The separate shop in `store-adewire-online` calls this backend at `http://127.0.0.1:3001/api/storefront`. That path uses the field names the shop already expects (`store_name`, `/shop`, `/auth/login`, `/my/checkout`). `store-adewire-online/.env.local` points there.

Base URL for a new client: `http://localhost:3001`

This API is the catalog and checkout for a separate ecommerce app. It reads products, prices, and stock from ZemenStock and writes each paid or placed order back as a sale, so the inventory screens stay in sync.

Image paths such as `/uploads/photo.png` are relative. Prefix them with the base URL.

Money uses the currency from `GET /store/settings` (ETB by default). Product `cost` is never returned.

## Requirements before the shop can sell

1. The backend is running (`npm run start` in `backend`) and Postgres is up. Tables for the store are created on startup.
2. Products exist, with `price`, and optionally `category`, `brand`, and images.
3. Stock for the online shop is the quantity in one warehouse:
   - `STORE_WAREHOUSE_ID` in `backend/.env`, or
   - `onlineWarehouseId` from `PATCH /store/admin/settings`, or
   - the warehouse whose name contains "store" (this project uses **Store Warehouse**).
4. Move or purchase stock into that warehouse. `availableQty` is only that warehouse, so the shop cannot sell units that sit in another warehouse.
5. Set `STOREFRONT_ADMIN_KEY` in `backend/.env` before the server is reachable from the internet. Until it is set, `/store/admin` is open.
6. Set `CORS_ORIGIN` to the ecommerce origin when the browser calls this API directly. Leaving it unset allows every origin.
7. Call `POST /store/admin/sync` once so category and brand names already typed on products become real records you can describe and sort.

Customer accounts are separate from inventory staff. A shopper register creates a customer in People. Guest checkout also creates a customer when the email is new.

## Two kinds of access

| Who | How |
| --- | --- |
| Shop pages (catalog, cart, guest checkout) | No key. The cart id is the secret for that cart. |
| Signed-in shopper | `Authorization: Bearer <token>` from register or login. Tokens last 30 days. |
| Your ecommerce server, or you, managing the shop | Header `x-store-key: <STOREFRONT_ADMIN_KEY>` on `/store/admin`. |

Errors look like `{ "statusCode": 400, "message": "Cart is empty", "error": "Bad Request" }`.

`GET /store` lists every public path.

## What the shop should call

### Open the store

`GET /store/home` returns settings, banners, the category tree, brands, collections, featured products, and the 8 newest products.

`GET /store/settings` returns:

```json
{
  "storeName": "Store",
  "currency": "ETB",
  "currencySymbol": "Br",
  "supportEmail": null,
  "taxPercent": 0,
  "warehouse": { "id": "wh-store", "name": "Store Warehouse" }
}
```

`GET /store/filters` returns the options for a filter sidebar: categories, brands, collections, units, price min/max, and in-stock counts.

`GET /store/payment-methods` returns cash on delivery and bank transfer accounts.

`GET /store/shipping-methods` returns active shipping choices. Pickup and Delivery are created at price 0. Change the delivery price in admin when you want to charge for it.

`GET /store/promotions` returns discount codes you marked `listed: true`. Secret codes are not listed. The shopper applies a code on the cart.

### Catalog

`GET /store/categories` is a tree. A parent count includes its children. `GET /store/categories/:slug` returns that category plus its products, including products in child categories.

`GET /store/brands` and `GET /store/brands/:slug`

`GET /store/collections` and `GET /store/collections/:slug`

`GET /store/products/featured` returns the products you pinned. If you have not pinned any, it returns the latest in-stock products and `"source": "latest"`.

`GET /store/products/:id` accepts a product id or a slug (the slug is the product code, lowercased, for example `amx-500`). The payload includes images, stock, review average, and related products from the same category.

`GET /store/products` is search and the product grid.

| Query | Meaning |
| --- | --- |
| `q` | Search name, code, generic name, category, brand, description |
| `category` | Category slug. Includes child categories |
| `brand` | Brand slug or brand name |
| `collection` | Collection slug |
| `minPrice`, `maxPrice` | Catalog price |
| `inStock` | `true` or `false` |
| `featured` | `true` or `false` |
| `sort` | `newest` (default), `price_asc`, `price_desc`, `name` |
| `page`, `limit` | `limit` is 1–100, default 20 |

Each list includes `currency`, `currencySymbol`, `warehouse`, `items`, `page`, `limit`, `total`, and `pages`.

A product looks like:

```json
{
  "id": "71916dfd-a2fd-42cb-aa93-72d655af1b52",
  "name": "Amoxicillin 500",
  "slug": "amx-500",
  "code": "AMX-500",
  "price": 9.25,
  "compareAtPrice": null,
  "category": { "name": "Antibiotic", "slug": "antibiotic" },
  "brand": { "name": "Adewire", "slug": "adewire" },
  "images": ["/uploads/example.png"],
  "imageUrl": "/uploads/example.png",
  "description": null,
  "availableQty": 2,
  "inStock": true,
  "featured": false,
  "unit": "Box"
}
```

`compareAtPrice` is the old price you set in admin, for a sale badge. The amount charged is always `price`.

### Reviews

`GET /store/products/:id/reviews?page=1&limit=20`

`POST /store/products/:id/reviews` requires a shopper token.

```json
{ "rating": 5, "title": "Works well", "body": "Arrived sealed." }
```

Rating is 1–5. One review per customer per product. Posting again updates it. Reviews are public immediately. Hide one with `PATCH /store/admin/reviews/:id` `{ "published": false }`.

### Cart

`POST /store/carts` with an empty body. Keep the returned `id`. Anyone with that id can change the cart, so the ecommerce app should store it in the shopper session, not in a public URL.

`POST /store/carts/:id/items`

```json
{ "productId": "71916dfd-a2fd-42cb-aa93-72d655af1b52", "qty": 1 }
```

`productId` may be a slug. Adding the same product increases the quantity. The quantity cannot pass `availableQty`.

`PATCH /store/carts/:id/items/:itemId` `{ "qty": 2 }` sets the quantity. `0` removes the line.

`DELETE /store/carts/:id/items/:itemId`

`GET /store/carts/:id` reprices the cart from current catalog prices. Cart totals include tax and do not include shipping. Shipping is chosen at checkout. `ready` is false when a line is no longer for sale or the stock dropped.

`PUT /store/carts/:id/coupon` `{ "code": "SAVE10" }`

`DELETE /store/carts/:id/coupon`

`POST /store/discounts/validate` `{ "code": "SAVE10", "cartId": "..." }` checks a code without saving it.

`POST /store/carts/:id/attach` with a shopper token ties the cart to that customer.

### Customers

`POST /store/customers/register`

```json
{ "name": "Sara Bekele", "email": "sara@example.com", "password": "at-least-8", "phone": "0911000000" }
```

Returns `{ token, expiresAt, customer }`. The password is stored hashed. `customer.id` is the inventory customer id.

`POST /store/customers/login` `{ "email": "sara@example.com", "password": "at-least-8" }`

`DELETE /store/customers/session` with the bearer token.

`GET /store/customers/me`

`PATCH /store/customers/me` `{ "name": "Sara B.", "phone": "0911000000", "email": "sara@example.com" }`

Addresses:

- `GET /store/customers/me/addresses`
- `POST /store/customers/me/addresses`
- `PATCH /store/customers/me/addresses/:id`
- `DELETE /store/customers/me/addresses/:id`

```json
{
  "label": "Home",
  "fullName": "Sara Bekele",
  "phone": "0911000000",
  "line1": "Bole Road",
  "line2": "House 12",
  "city": "Addis Ababa",
  "region": "Addis Ababa",
  "country": "Ethiopia",
  "postalCode": "1000",
  "isDefault": true
}
```

Wishlist, with the bearer token:

- `GET /store/customers/me/wishlist`
- `POST /store/customers/me/wishlist` `{ "productId": "<id or slug>" }`
- `DELETE /store/customers/me/wishlist/:productId`

`GET /store/customers/me/orders` lists that customer's storefront orders.

### Checkout

`POST /store/checkout`

Guest body:

```json
{
  "cartId": "<cart id>",
  "customer": { "name": "Sara Bekele", "email": "sara@example.com", "phone": "0911000000" },
  "address": {
    "fullName": "Sara Bekele",
    "phone": "0911000000",
    "line1": "Bole Road",
    "city": "Addis Ababa",
    "country": "Ethiopia"
  },
  "shippingMethodId": "<id from GET /store/shipping-methods>",
  "paymentMethod": "cash",
  "payNow": false,
  "notes": "Call on arrival"
}
```

Signed-in checkout can omit `customer`. Add `"saveAddress": true` to store the address on the account.

`paymentMethod` is `cash` or `bank`.

- `payNow: false` places the order unpaid (cash on delivery, or bank transfer still to be confirmed). The sale in inventory stays pending.
- `payNow: true` marks the product total paid. `paymentMethod: "bank"` also needs `bankId` from `GET /store/payment-methods`.

The response `totals.payable` is what the shopper pays: products, minus the coupon, plus tax, plus shipping.

The inventory sale total is products minus the coupon. Tax and shipping are stored on the storefront order. With tax 0 and shipping 0, the two totals match. Display `totals` from this response in the shop.

Placing the order deducts stock in the online warehouse immediately and creates a sale (`SL_0004`, and so on). The shopper-facing status starts at `placed`. In the inventory app the sale is marked delivered because that is the status that moves stock. Fulfill the package from `GET /store/admin/orders`, not by reading the sale status as "already handed to the customer".

The cart is deleted after a successful checkout.

### Orders

`GET /store/orders/:reference` with the bearer token of the owner, or `?email=` the email used at checkout.

`GET /store/orders/lookup?reference=SL_0004&email=sara@example.com` is the same check for a guest order-status page.

`POST /store/orders/:reference/cancel` `{ "email": "sara@example.com" }` for a guest, or the bearer token for the owner. The customer can cancel while the status is `placed` or `confirmed`. Cancelling puts the stock back and frees the coupon use.

## Admin API

Send `x-store-key` when `STOREFRONT_ADMIN_KEY` is set.

`GET /store/admin` shows whether the key is required, the warehouse, and counts.

`POST /store/admin/sync` creates category and brand rows from the names already on products.

### Products

`GET /store/admin/products` includes unpublished products (`published: false`).

`PATCH /store/admin/products/:id`

```json
{ "published": true, "description": "Long shop description", "compareAtPrice": 12 }
```

`published: false` hides the product from the shop. `description` replaces the inventory note on the storefront only. Send `compareAtPrice: null` to clear it.

### Categories, brands, collections

Categories and brands that exist only as text on a product still appear in the public catalog. Create a record when you want a description, image, or sort order.

`POST /store/admin/categories`

```json
{
  "name": "Antibiotic",
  "description": "Prescription antibiotics",
  "imageUrl": "/uploads/category.png",
  "parentId": null,
  "sortOrder": 0,
  "published": true
}
```

`PATCH /store/admin/categories/:id` with the same shape. Renaming a category renames it on the products. `published: false` hides the category and its products.

`DELETE /store/admin/categories/:id` is refused while products still use that name.

Brands use the same shape without `parentId`, under `/store/admin/brands`.

`POST /store/admin/collections`

```json
{
  "name": "Clinic essentials",
  "description": "Items clinics reorder",
  "imageUrl": null,
  "sortOrder": 0,
  "published": true,
  "productIds": ["71916dfd-a2fd-42cb-aa93-72d655af1b52"]
}
```

`PUT /store/admin/collections/:id/products` `{ "productIds": ["..."] }` replaces the list. Order in the array is the shop order.

### Discounts

`POST /store/admin/discounts`

```json
{
  "code": "SAVE10",
  "name": "Ten percent off",
  "type": "percent",
  "value": 10,
  "minSubtotal": 50,
  "startsAt": null,
  "endsAt": null,
  "active": true,
  "listed": true,
  "usageLimit": 100,
  "productId": null,
  "category": "Antibiotic"
}
```

`type` is `percent` (value 0.01–100) or `fixed` (amount off). Set `productId` or `category`, not both. Leave both empty for the whole cart. `category` is the product category name or its slug. `listed: true` publishes the code on `GET /store/promotions`.

### Featured, banners, reviews, shipping, settings

`PUT /store/admin/featured`

```json
{ "items": [{ "productId": "71916dfd-a2fd-42cb-aa93-72d655af1b52", "sortOrder": 0 }] }
```

Send `{ "items": [] }` to clear the list. The shop then falls back to the latest in-stock products.

`POST /store/admin/banners`

```json
{ "title": "Clinic week", "subtitle": "Free pickup", "imageUrl": "/uploads/banner.png", "linkUrl": "/collections/clinic-essentials", "sortOrder": 0, "active": true }
```

`POST /store/admin/shipping-methods`

```json
{ "name": "City delivery", "description": "Addis Ababa", "price": 150, "active": true, "minDays": 1, "maxDays": 2, "sortOrder": 2 }
```

`PATCH /store/admin/settings`

```json
{
  "storeName": "Adewire",
  "currency": "ETB",
  "currencySymbol": "Br",
  "supportEmail": "shop@example.com",
  "taxPercent": 15,
  "onlineWarehouseId": "wh-store"
}
```

`taxPercent` is 0–100 and applies to the merchandise total after the coupon. Send `onlineWarehouseId: null` to fall back to the warehouse name rule.

### Order fulfillment

`GET /store/admin/orders`

`PATCH /store/admin/orders/:id`

```json
{ "status": "confirmed" }
```

Status values: `placed`, `confirmed`, `shipped`, `delivered`, `cancelled`.

`cancelled` returns the stock and restores one use of the coupon. A customer can only cancel before the order is `shipped`. Admin can cancel from any status except an order that is already cancelled.

## Minimal shop flow

1. `GET /store/home` for the landing page.
2. `GET /store/filters` and `GET /store/products?q=amox&inStock=true&sort=price_asc` for search.
3. `GET /store/products/amx-500` for the product page.
4. `POST /store/carts`, then `POST /store/carts/:id/items`.
5. `GET /store/shipping-methods` and `GET /store/payment-methods`.
6. `POST /store/checkout`.
7. Show `reference` and `totals.payable` on the confirmation page.

## Example

```bash
curl -s http://localhost:3001/store/products | head
curl -s -X POST http://localhost:3001/store/carts
curl -s -X POST http://localhost:3001/store/carts/CART_ID/items \
  -H 'Content-Type: application/json' \
  -d '{"productId":"amx-500","qty":1}'
```
