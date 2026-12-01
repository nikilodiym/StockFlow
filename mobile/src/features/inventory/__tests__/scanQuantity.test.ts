jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => ({}) }));
jest.mock('../../../app/providers/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('../../../app/providers/DialogProvider', () => ({ useDialog: () => ({ showDialog: jest.fn() }) }));
jest.mock('../../../app/providers/SettingsProvider', () => ({
    useSettings: () => ({ soundOn: true, vibrationOn: true }),
}));
jest.mock('../../products/hooks/useProducts', () => ({ useProducts: () => ({ products: [] }) }));
jest.mock('../hooks/useInventory', () => ({
    useInventory: () => ({
        addItem: mockAddItem,
        // Reproduce the stale shared amount that used to leak across documents.
        quantity: '141',
        scanDocumentId: mockDocument.type,
        savedDocs: [mockDocument],
    }),
}));
jest.mock('../../../hooks/usePermissions', () => ({
    usePermissions: () => ({ requirePermission: jest.fn(), reportError: jest.fn() }),
}));
jest.mock('../../products/services/ProductService', () => ({
    ProductService: { findByBarcode: jest.fn(), find: jest.fn() },
}));
jest.mock('../../scanner/services/ScanFeedbackService', () => ({
    ScanFeedbackService: { play: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock('../../../services/sync/ActivityService', () => ({ ActivityService: { record: jest.fn() } }));

import { useAddProduct } from '../hooks/useAddProduct';
import { ProductService } from '../../products/services/ProductService';
const mockAddItem = jest.fn();
const mockDocument = { id: 'draft', type: 'receipt', warehouse: 1 };
const product = { id: 1, sku: 'A1', barcode: '4820119020001', name: 'Товар', unit: 'шт', stock: 141 };

beforeEach(() => {
    jest.clearAllMocks();
    mockAddItem.mockResolvedValue(undefined);
    jest.mocked(ProductService.findByBarcode).mockResolvedValue(product);
});

it.each(['receipt', 'writeoff', 'inventory', 'transfer'])('adds one unit per scan in a %s document', async (type) => {
    mockDocument.type = type;
    const { find } = useAddProduct();
    expect(await find(product.barcode, 'scan')).toBe(true);
    expect(await find(product.barcode, 'scan')).toBe(true);
    expect(mockAddItem).toHaveBeenCalledTimes(2);
    for (const [, amount] of mockAddItem.mock.calls) expect(amount).toBe(1);
});

it('keeps an explicitly entered manual amount', async () => {
    expect(await useAddProduct().add(product, '14')).toBe(true);
    expect(mockAddItem).toHaveBeenCalledWith(product, 14);
});

it('defaults a direct addition to one unit despite the stale amount', async () => {
    expect(await useAddProduct().add(product)).toBe(true);
    expect(mockAddItem).toHaveBeenCalledWith(product, 1);
});

it('does not add an unknown barcode', async () => {
    jest.mocked(ProductService.findByBarcode).mockResolvedValue(null);
    expect(await useAddProduct().find('unknown', 'scan')).toBe(false);
    expect(mockAddItem).not.toHaveBeenCalled();
});
