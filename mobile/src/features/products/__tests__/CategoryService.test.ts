import type { SQLiteDatabase } from 'expo-sqlite';
import { CategoryService } from '../services/CategoryService';
import { apiRequest } from '../../../services/api/client';
import { ProductRepository } from '../repositories/ProductRepository';
jest.mock('../../../services/api/client', () => ({ apiRequest: jest.fn(), readJson: async (r: Response) => r.json() }));
jest.mock('../repositories/ProductRepository', () => ({ ProductRepository: { upsertFromServer: jest.fn() } }));
const response = (data: unknown, status = 200) => ({ ok: status < 400, status, json: async () => data }) as Response;
beforeEach(() => jest.clearAllMocks());
it('lists every active category page', async () => {
    jest.mocked(apiRequest).mockResolvedValueOnce(response({ results: [{ id: 1, name: 'A' }], next: 'http://server/api/categories/?page=2' }))
        .mockResolvedValueOnce(response({ results: [{ id: 2, name: 'B' }], next: null }));
    expect(await CategoryService.list('http://server/api', 'jwt')).toHaveLength(2);
    expect(apiRequest).toHaveBeenLastCalledWith('http://server/api', '/categories/?page=2', { token: 'jwt' });
});
it('creates a trimmed category and returns its id', async () => {
    jest.mocked(apiRequest).mockResolvedValue(response({ id: 5, name: 'Фарби' }, 201));
    expect(await CategoryService.create('http://server/api', 'jwt', ' Фарби ')).toMatchObject({ id: 5 });
    expect(apiRequest).toHaveBeenCalledWith('http://server/api', '/categories/', { method: 'POST', token: 'jwt', body: { name: 'Фарби' } });
});
it('validates the name before writing', async () => {
    await expect(CategoryService.create('http://server/api', 'jwt', ' ')).rejects.toThrow('120');
    expect(apiRequest).not.toHaveBeenCalled();
});
it('assigns a scanned product by server id and updates the cached category', async () => {
    const saved = { id: 42, sku: 'A', name: 'Товар', unit: 'шт', stock: 0, category_id: 5, category: 'Фарби' };
    jest.mocked(apiRequest).mockResolvedValue(response(saved));
    const db = {} as SQLiteDatabase;
    await CategoryService.assign(db, 'http://server/api', 'jwt', { ...saved, id: 7, server_id: 42, barcode: '123' }, { id: 5, name: 'Фарби' });
    expect(apiRequest).toHaveBeenCalledWith('http://server/api', '/products/42/', { method: 'PATCH', token: 'jwt', body: { category_id: 5 } });
    expect(ProductRepository.upsertFromServer).toHaveBeenCalledWith(db, saved);
});
it('keeps local data unchanged when the server denies permission', async () => {
    jest.mocked(apiRequest).mockResolvedValue(response({ detail: 'Лише адміністратор' }, 403));
    await expect(CategoryService.assign({} as SQLiteDatabase, 'http://server/api', 'jwt',
        { id: 7, server_id: 42, sku: 'A', name: 'Товар', unit: 'шт', stock: 0, barcode: '' }, null)).rejects.toMatchObject({ status: 403 });
    expect(ProductRepository.upsertFromServer).not.toHaveBeenCalled();
});
