export type ImportColumn = {
  name: string;
  required: boolean;
  hint?: string;
};

function sampleCsv(columns: ImportColumn[], row: string[]) {
  return `${columns.map((column) => column.name).join(",")}\n${row.join(",")}\n`;
}

const productColumns: ImportColumn[] = [
  { name: "name", required: true },
  { name: "code", required: true, hint: "code must be not exist already" },
  { name: "category", required: true },
  { name: "brand", required: false },
  { name: "cost", required: true },
  { name: "price", required: true },
  { name: "unit", required: true, hint: "Short name stored on the product, such as pc or kg" },
  { name: "stock_alert", required: false },
  { name: "note", required: false },
];

export const productImport = {
  name: "products-sample.csv",
  path: "/products/import",
  columns: productColumns,
  csv: sampleCsv(productColumns, ["Sample product", "SAMPLE-001", "Medicine", "Acme", "10", "15", "pcs", "2", ""]),
};

const saleColumns: ImportColumn[] = [
  { name: "customer", required: true, hint: "must already exist" },
  { name: "warehouse", required: true, hint: "must already exist" },
  { name: "product_code", required: true, hint: "must already exist" },
  { name: "qty", required: true },
  { name: "unit_price", required: true },
  { name: "reference", required: false, hint: "must not exist already. Same reference groups lines" },
  { name: "discount", required: false },
  { name: "payment_status", required: false, hint: "pending, partial, or paid" },
  { name: "payment_method", required: false, hint: "cash or bank" },
  { name: "paid_amount", required: false },
];

export const saleImport = {
  name: "sales-sample.csv",
  path: "/sales/import",
  columns: saleColumns,
  csv: sampleCsv(saleColumns, ["Generic Customer", "Main Warehouse", "SAMPLE-001", "1", "15", "", "0", "pending", "", ""]),
};

const purchaseColumns: ImportColumn[] = saleColumns.map((column) =>
  column.name === "customer" ? { ...column, name: "supplier" } : column,
);

export const purchaseImport = {
  name: "purchases-sample.csv",
  path: "/purchases/import",
  columns: purchaseColumns,
  csv: sampleCsv(purchaseColumns, ["Generic Supplier", "Main Warehouse", "SAMPLE-001", "1", "10", "", "0", "pending", "", ""]),
};

const peopleColumns: ImportColumn[] = [
  { name: "name", required: true, hint: "must not exist already" },
  { name: "phone", required: false },
  { name: "email", required: false },
];

export function peopleImport(role: "customer" | "supplier") {
  return {
    name: `${role}s-sample.csv`,
    path: `/people/import?role=${role}`,
    columns: peopleColumns,
    csv: sampleCsv(peopleColumns, ["Sample person", "0911000000", "sample@example.com"]),
  };
}
