import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useSettings } from '../../../app/providers/SettingsProvider';
import { usePermissions } from '../../../hooks/usePermissions';
import { useResponsiveStyles } from '../../../hooks/useResponsiveStyles';
import Button from '../../../components/ui/Button';
import Input from '../../../components/ui/Input';
import Icon from '../../../components/ui/Icon';
import { CategoryService } from '../services/CategoryService';
import type { Category } from '../types/product.types';

export default function CategoryPickerSheet({ visible, selectedId, onSelect, onClose }: {
    visible: boolean; selectedId?: number | null;
    onSelect: (category: Category | null, accessToken: string) => void | Promise<void>; onClose: () => void;
}) {
    const s = useResponsiveStyles(styles);
    const insets = useSafeAreaInsets();
    const { height } = useWindowDimensions();
    const { token, refreshToken } = useAuth();
    const { serverUrl } = useSettings();
    const { requirePermission } = usePermissions();
    const [categories, setCategories] = useState<Category[]>([]);
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!visible) return;
        let active = true;
        setLoading(true); setError(''); setName('');
        void CategoryService.list(serverUrl, token).then(rows => { if (active) setCategories(rows); })
            .catch(async error => {
                if (error.status === 401) await refreshToken();
                if (active) setError(error.message);
            }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
        // A renewed token triggers a fresh load; renewal itself is requested only after a 401.
    }, [visible, serverUrl, token, refreshToken]);
    const select = async (category: Category | null) => {
        if (busy) return;
        setBusy(true); setError('');
        try { requirePermission('catalog.create'); await onSelect(category, (await refreshToken()) ?? token); onClose(); }
        catch (error) { setError(error instanceof Error ? error.message : 'Не вдалося обрати категорію.'); }
        finally { setBusy(false); }
    };
    const create = async () => {
        if (busy || loading) return;
        setBusy(true); setError('');
        try {
            requirePermission('catalog.create');
            const access = (await refreshToken()) ?? token;
            const existing = categories.find(category => category.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase());
            const category = existing ?? await CategoryService.create(serverUrl, access, name);
            setCategories(rows => rows.some(row => row.id === category.id) ? rows : [...rows, category]);
            await onSelect(category, access); onClose();
        } catch (error) { setError(error instanceof Error ? error.message : 'Не вдалося створити категорію.'); }
        finally { setBusy(false); }
    };
    return <Modal transparent visible={visible} animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
        <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={[s.sheet, { maxHeight: height * .85, paddingBottom: Math.max(insets.bottom, 20) }]}>
                <View style={s.header}>
                    <Text style={s.title}>Категорія товару</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel="Закрити категорії" disabled={busy} onPress={onClose} hitSlop={12}>
                        <Icon name="close" />
                    </Pressable>
                </View>
                {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
                <ScrollView keyboardShouldPersistTaps="handled">
                    {loading ? <Text style={s.help}>Завантаження категорій…</Text> : <>
                        {[null, ...categories].map(category => <Pressable key={category?.id ?? 'none'}
                            accessibilityRole="radio" accessibilityState={{ checked: (category?.id ?? null) === (selectedId ?? null), disabled: busy }}
                            disabled={busy} style={s.row} onPress={() => void select(category)}>
                            <Text style={s.name}>{category?.name ?? 'Без категорії'}</Text>
                            {(category?.id ?? null) === (selectedId ?? null) && <Icon name="check" color="#12715B" size={20} />}
                        </Pressable>)}
                    </>}
                    <Input label="Нова категорія" placeholder="Наприклад, Будівельні матеріали" value={name} onChangeText={setName} maxLength={120} editable={!busy} />
                    <Button label={busy ? 'Збереження…' : 'Створити й обрати'} icon="plus" disabled={busy || loading || !name.trim()} onPress={() => void create()} />
                </ScrollView>
            </View>
        </KeyboardAvoidingView>
    </Modal>;
}
const styles = StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,.4)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    title: { color: '#182021', fontSize: 20, fontWeight: '600' },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderColor: '#EDEDED' },
    name: { flex: 1, color: '#182021', fontSize: 16 },
    help: { fontSize: 14, color: '#606876', paddingVertical: 16 },
    error: { fontSize: 14, color: '#C74747', marginBottom: 10 },
});
