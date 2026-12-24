import {
  createProduct,
  createUnit,
  createWarehouse,
  deleteProduct,
  deleteUnit,
  downloadProducts,
  getProduct,
  getProducts,
  getUnits,
  getWarehouses,
  importProducts,
  updateProduct,
} from "@/lib/api";

/** Catalog domain: products, warehouses, units. */
export const catalogService = {
  listWarehouses: getWarehouses,
  createWarehouse,
  listProducts: getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  downloadProducts,
  importProducts,
  listUnits: getUnits,
  createUnit,
  deleteUnit,
};
