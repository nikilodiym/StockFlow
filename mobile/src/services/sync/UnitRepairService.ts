import type { SQLiteDatabase } from 'expo-sqlite';
import type { ServerProduct } from '../../features/products/types/product.types';
import type { LegacySyncPayload } from '../../features/inventory/types/document.types';

type ServerUnit = { id: number; code: string; name: string };

/** Repair numeric unit labels using the authoritative catalog; quantities are kept intact. */
export async function repairLegacyUnits(db: SQLiteDatabase, products: ServerProduct[], units: ServerUnit[]): Promise<void> {
    if (!products.length) return;
    const catalog = new Map(products.map(product => [product.sku, product]));
    const locals = await db.getAllAsync<{ id: number; sku: string }>('SELECT id,sku FROM products');
    const byId = new Map(locals.map(local => [local.id, catalog.get(local.sku)]));
    const canonical = (productId: number, label: string): string => {
        if (!/^\d+$/.test(String(label))) return label;
        // Numeric names/codes in the real unit registry remain valid names/codes.
        if (units.some(unit => unit.name === label || unit.code === label)) return label;
        const product = byId.get(productId);
        if (!product) return label;
        if (product.base_unit === Number(label)) return product.unit;
        const packing = product.packings?.find(unit => unit.unit === Number(label));
        if (packing) return packing.unit_name;
        return product.unit;
    };
    const lines = await db.getAllAsync<{ id: number; product_id: number; unit: string }>('SELECT id,product_id,unit FROM lines');
    for (const line of lines) {
        const unit = canonical(line.product_id, line.unit);
        if (unit !== line.unit) await db.runAsync('UPDATE lines SET unit=? WHERE id=?', [unit, line.id]);
    }
    const queued = await db.getAllAsync<{ id: string; payload: string }>('SELECT id,payload FROM outbox');
    for (const entry of queued) {
        let payload: LegacySyncPayload;
        try { payload = JSON.parse(entry.payload) as LegacySyncPayload; } catch { continue; }
        if (!payload || !Array.isArray(payload.changes)) continue;
        let changed = false;
        for (const change of payload.changes) {
            if (!Array.isArray(change?.document?.lines)) continue;
            for (const line of change.document.lines) {
                if (!line || typeof line.product !== 'number') continue;
                const unit = canonical(line.product, line.unit);
                if (unit !== line.unit) { line.unit = unit; changed = true; }
            }
        }
        if (changed) await db.runAsync('UPDATE outbox SET payload=? WHERE id=?', [JSON.stringify(payload), entry.id]);
    }
}
