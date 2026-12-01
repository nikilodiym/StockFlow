/** Mapping between the `products` SQLite table and the Product type. */
import { TABLES } from '../../../database/schema';
import type { Product, ServerProduct } from '../types/product.types';

type ProductRow = {
    id: number;
    sku: string | null;
    barcode: string | null;
    name: string | null;
    unit: string | null;
    stock: number | null;
    server_id?: number | null;
    units_json?: string | null;
    category_id?: number | null;
    category_name?: string | null;
};

export const ProductModel = {
    table: TABLES.products,

    fromRow(row: ProductRow): Product {
        let units: Product['units'] = [];
        try {
            units = JSON.parse(row.units_json || '[]') as Product['units'];
        } catch {
            /* Old local records have no conversions. */
        }
        return {
            id: row.id,
            sku: row.sku ?? '',
            barcode: row.barcode ?? '',
            name: row.name ?? '',
            unit: row.unit || 'шт',
            stock: Number(row.stock ?? 0),
            server_id: row.server_id ?? null,
            units,
            category_id: row.category_id ?? null,
            category: row.category_name ?? '',
        };
    },

    /** Local column values from a server product (pull). */
    fromServer(product: ServerProduct): Omit<Product, 'id'> {
        return {
            sku: product.sku,
            barcode: product.barcode || '',
            name: product.name,
            unit: product.unit || 'шт',
            stock: Number(product.stock) || 0,
            server_id: product.id,
            units: (product.packings ?? []).map((p) => ({ name: p.unit_name, factor: Number(p.factor) })),
            category_id: product.category_id ?? null,
            category: product.category ?? '',
        };
    },
};
