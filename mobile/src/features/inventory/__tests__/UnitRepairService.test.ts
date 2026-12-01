import type { SQLiteDatabase } from 'expo-sqlite';
import { repairLegacyUnits } from '../../../services/sync/UnitRepairService';
import type { ServerProduct } from '../../products/types/product.types';
const product: ServerProduct = { id: 42, sku: 'A', name: 'Товар', unit: 'шт', base_unit: 1,
    barcode: '123', stock: 0, is_active: true, packings: [{ unit: 3, unit_name: 'упак', factor: 12 }] };
const units = [{ id: 1, code: 'pcs', name: 'шт' }, { id: 3, code: 'pack', name: 'упак' }];
function setup(unit = '5') {
    const payload = { changes: [{ document: { id: 'draft', status: 'draft', lines: [{ product: 7, quantity: 21, unit }] } }] };
    const db = { getAllAsync: jest.fn(async (sql: string) => {
        if (sql.includes('FROM products')) return [{ id: 7, sku: 'A' }];
        if (sql.includes('FROM lines')) return [{ id: 9, product_id: 7, unit }];
        return [{ id: 'draft', payload: JSON.stringify(payload) }];
    }), runAsync: jest.fn() } as unknown as SQLiteDatabase;
    return { db, payload };
}
it.each([['5', 'шт'], ['1', 'шт'], ['3', 'упак']])('repairs unit %s in both saved lines and outbox without changing quantity', async (oldUnit, newUnit) => {
    const { db, payload } = setup(oldUnit);
    await repairLegacyUnits(db, [product], units);
    expect(db.runAsync).toHaveBeenCalledWith('UPDATE lines SET unit=? WHERE id=?', [newUnit, 9]);
    payload.changes[0].document.lines[0].unit = newUnit;
    expect(db.runAsync).toHaveBeenCalledWith('UPDATE outbox SET payload=? WHERE id=?', [JSON.stringify(payload), 'draft']);
    expect(payload.changes[0].document.lines[0].quantity).toBe(21);
});
it('preserves a legitimate numeric code from the server registry', async () => {
    const { db } = setup();
    await repairLegacyUnits(db, [product], [...units, { id: 6, code: '5', name: 'Коробка' }]);
    expect(db.runAsync).not.toHaveBeenCalled();
});
it('does not guess a unit for a product absent from the authoritative pull', async () => {
    const { db } = setup();
    await repairLegacyUnits(db, [{ ...product, sku: 'different' }], units);
    expect(db.runAsync).not.toHaveBeenCalled();
});
it('keeps explicit named units unchanged', async () => {
    const { db } = setup('упак');
    await repairLegacyUnits(db, [product], units);
    expect(db.runAsync).not.toHaveBeenCalled();
});
