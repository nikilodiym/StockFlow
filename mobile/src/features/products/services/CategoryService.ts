import type { SQLiteDatabase } from 'expo-sqlite';
import { apiRequest, readJson } from '../../../services/api/client';
import { ProductRepository } from '../repositories/ProductRepository';
import type { Category, Product, ServerProduct } from '../types/product.types';

async function result<T>(response: Response): Promise<T> {
    const data = await readJson<T & { detail?: string; name?: string[] }>(response);
    if (!response.ok) throw Object.assign(new Error(data.detail || (Array.isArray(data.name) ? data.name.join(' ') : '') ||
        (response.status === 403 ? 'Змінювати категорії може лише адміністратор.' : 'Не вдалося оновити категорію.')), { status: response.status });
    return data;
}

export const CategoryService = {
    async list(serverUrl: string, token: string): Promise<Category[]> {
        let path: string | null = '/categories/?is_active=true';
        const rows: Category[] = [];
        while (path) {
            const data: Category[] | { results: Category[]; next?: string | null } =
                await result(await apiRequest(serverUrl, path, { token }));
            if (Array.isArray(data)) return rows.concat(data);
            rows.push(...data.results);
            if (data.next) {
                const base = new URL(serverUrl);
                const next: URL = new URL(data.next, serverUrl);
                if (next.origin !== base.origin || !next.pathname.startsWith(base.pathname.replace(/\/$/, '') + '/'))
                    throw new Error('Сервер повернув некоректну адресу списку категорій.');
                path = next.pathname.slice(base.pathname.replace(/\/$/, '').length) + next.search;
            } else path = null;
        }
        return rows;
    },
    async create(serverUrl: string, token: string, name: string): Promise<Category> {
        name = name.trim();
        if (!name || name.length > 120) throw new Error('Назва категорії має містити від 1 до 120 символів.');
        return result(await apiRequest(serverUrl, '/categories/', { method: 'POST', token, body: { name } }));
    },
    async assign(db: SQLiteDatabase, serverUrl: string, token: string, product: Product, category: Category | null): Promise<void> {
        if (!product.server_id) throw new Error('Спочатку синхронізуйте каталог, щоб змінити категорію товару.');
        const saved = await result<ServerProduct>(await apiRequest(serverUrl, `/products/${product.server_id}/`, {
            method: 'PATCH', token, body: { category_id: category?.id ?? null },
        }));
        await ProductRepository.upsertFromServer(db, saved);
    },
};
