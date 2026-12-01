import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { UserData } from '../features/auth/types/auth.types';
import { ActivityService } from '../services/sync/ActivityService';

export function activityWarehouse(user: UserData | null, selected: number): number | null {
    if (user?.is_staff) return selected;
    const memberships = user?.memberships ?? [];
    return (memberships.find(m => m.warehouse === selected) ??
        memberships.find(m => m.is_default) ?? memberships[0])?.warehouse ?? null;
}

/** Send presence on login and scans promptly; document auto-sync remains a separate setting. */
export function useActivityReporting({ db, serverUrl, token, user, isAuthenticated, online, warehouse, refreshToken }: {
    db: SQLiteDatabase;
    serverUrl: string;
    token: string;
    user: UserData | null;
    isAuthenticated: boolean;
    online: boolean;
    warehouse: number;
    refreshToken: () => Promise<string | null>;
}) {
    const userId = user?.id;
    const selected = activityWarehouse(user, warehouse);
    useEffect(() => {
        if (!isAuthenticated || !userId || !token || !online || selected === null) return;
        let active = true;
        let reporting = false;
        let dirty = false;
        let scheduled: ReturnType<typeof setTimeout> | undefined;
        const schedule = () => {
            if (active && scheduled === undefined) scheduled = setTimeout(() => {
                scheduled = undefined;
                void report();
            }, 250);
        };
        const report = async () => {
            if (!active || AppState.currentState !== 'active') return;
            if (reporting) { dirty = true; return; }
            reporting = true;
            dirty = false;
            try {
                let more: boolean;
                try {
                    more = await ActivityService.report(db, serverUrl, token, userId, selected);
                } catch (error) {
                    if ((error as { status?: number }).status !== 401) throw error;
                    const renewed = await refreshToken();
                    if (!renewed || !active) return;
                    more = await ActivityService.report(db, serverUrl, renewed, userId, selected);
                }
                dirty ||= more;
            } catch (error) {
                // Durable events remain queued, including when the access token cannot be renewed.
                console.warn('Статистику ще не передано. Повторна спроба автоматична.', error);
            } finally {
                reporting = false;
                if (dirty) schedule();
            }
        };
        const unsubscribe = ActivityService.subscribe(change => {
            if (change.serverUrl === serverUrl && change.userId === userId) schedule();
        });
        void report();
        const timer = setInterval(() => void report(), 15000);
        const listener = AppState.addEventListener('change', state => {
            if (state === 'active') void report();
        });
        return () => {
            active = false;
            clearInterval(timer);
            clearTimeout(scheduled);
            unsubscribe();
            listener.remove();
        };
    }, [db, serverUrl, token, userId, isAuthenticated, online, selected, refreshToken]);
}
