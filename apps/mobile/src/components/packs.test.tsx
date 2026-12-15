import {
  type AppPackType,
  type CatalogProduct,
  emptyPackCart,
  type HouseholdMember,
  packLines,
  readPackConfig,
} from '@samkrushi/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { kg, packShortName } from '@/features/data/use-packs';
import { useCartStore } from '@/store/cart-store';
import { FillPackSheet, familySummary, PackSelector, PackStrip, suggestionQuantity } from './packs';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/lib/images', () => ({
  isPhoto: () => false,
  productImageUrl: () => null,
  resolveImageUrl: () => null,
}));

let mockSession: object | null = { user: { id: 'u1' } };
let mockMembers: HouseholdMember[] = [];
let mockConfig: unknown;
let mockProducts = new Map<string, CatalogProduct>();
const mockFetchCatalog = jest.fn();
jest.mock('@/features/data/auth', () => ({ useSession: () => ({ session: mockSession }) }));
jest.mock('@/features/data/family', () => ({
  useFamily: () => ({ data: mockMembers, isLoading: false }),
}));
jest.mock('@/features/data/use-delivery', () => ({
  useDelivery: () => ({ date: '2026-12-16', context: { zoneId: 'zone-1' } }),
}));
jest.mock('@/features/data/queries', () => ({
  useAppConfig: () => ({ data: mockConfig }),
  useCartProducts: () => ({ data: mockProducts }),
  fetchCatalog: (...args: unknown[]) => mockFetchCatalog(...args),
  queryKeys: { catalog: (input: unknown) => ['catalog', input] },
}));

const TYPES: AppPackType[] = [
  { code: 'three_day', name: '3-day pack', days: 3, isDefault: true, suggestionsEnabled: true },
  { code: 'five_day', name: '5-day pack', days: 5, isDefault: false, suggestionsEnabled: true },
  { code: 'one_week', name: '1-week pack', days: 7, isDefault: false, suggestionsEnabled: true },
];
const config = (suggestions: Record<string, unknown>) => {
  const data = {
    packTypes: TYPES,
    nutritionTargets: [
      { ageGroup: 'child' as const, vegetablesG: 250, fruitG: 100, milkMl: 500 },
      { ageGroup: 'teen' as const, vegetablesG: 400, fruitG: 100, milkMl: 500 },
      { ageGroup: 'adult' as const, vegetablesG: 400, fruitG: 100, milkMl: 300 },
    ],
    settings: { 'packs.suggestions': suggestions },
  };
  return { ...data, packs: readPackConfig(data) };
};
const ON = {
  meterEnabled: true,
  fillEnabled: true,
  vegetableCategoryCodes: ['veg'],
  fruitCategoryCodes: ['fruit'],
};

let n = 0;
function product(
  code: string,
  name: string,
  category: 'veg' | 'fruit',
  label: string,
  grams: string,
  pricePaise: number,
  maxOrderable: number,
  approx = false,
): CatalogProduct {
  n += 1;
  const hex = n.toString(16).padStart(2, '0');
  return {
    productId: `00000000-0000-4000-8000-0000000000${hex}`,
    productCode: code,
    slug: code.toLowerCase(),
    name,
    localName: null,
    description: null,
    category: { code: category, name: category, groupCode: null },
    baseUnit: 'kg',
    availabilityStatus: 'available',
    images: [],
    skus: [
      {
        skuId: `00000000-0000-4000-9000-0000000000${hex}`,
        skuCode: `${code}-1`,
        label,
        packQuantity: '1',
        baseUnit: 'kg',
        saleUnit: 'pack',
        pricePaise,
        minOrderPacks: 1,
        orderStepPacks: 1,
        maxOrderable,
        availabilityStatus: 'available',
        netGrams: grams,
        netGramsApprox: approx,
      },
    ],
    nutrition: null,
  };
}
const TOMATO = product('DEV-TOMATO', 'Tomato (DEV)', 'veg', '500 g', '500', 2400, 5);
const CARROT = product('DEV-CARROT', 'Carrot (DEV)', 'veg', '250 g', '250', 1500, 10);
const BANANA = product('DEV-BANANA', 'Banana (DEV)', 'fruit', '6 pcs', '600', 4200, 4, true);
const APPLE = product('DEV-APPLE', 'Apple (DEV)', 'fruit', '1 kg', '1000', 12000, 3);

function member(id: number, ageGroup: HouseholdMember['ageGroup']): HouseholdMember {
  return {
    id: `00000000-0000-4000-8000-00000000010${id}`,
    isAccountHolder: id === 1,
    displayName: null,
    ageGroup,
    version: 1,
    createdAt: `2026-12-14T0${id}:00:00.000Z`,
  };
}
const FAMILY = [member(1, 'adult'), member(2, 'adult'), member(3, 'teen'), member(4, 'child')];

function wrapper({ children }: { children: ReactNode }) {
  // No garbage-collection timers, so the test worker exits cleanly.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockSession = { user: { id: 'u1' } };
  mockMembers = FAMILY;
  mockConfig = config(ON);
  mockProducts = new Map([[TOMATO.productId, TOMATO]]);
  mockPush.mockReset();
  mockFetchCatalog.mockReset();
  mockFetchCatalog.mockImplementation((input: { categoryCode: string }) =>
    Promise.resolve({
      businessDate: '2026-12-16',
      products: input.categoryCode === 'veg' ? [TOMATO, CARROT] : [BANANA, APPLE],
      pagination: { page: 1, pageSize: 100, totalItems: 2, totalPages: 1 },
    }),
  );
  useCartStore.setState({ cart: emptyPackCart(), hydrated: true });
  const sku = TOMATO.skus[0];
  if (sku) {
    useCartStore.getState().add({
      sku,
      productId: TOMATO.productId,
      productName: TOMATO.name,
      imageUrl: null,
      quantity: 2,
    });
  }
});

describe('pack helpers', () => {
  it('names the packs, the weights and the family', () => {
    expect(packShortName(3)).toBe('3 days');
    expect(packShortName(7)).toBe('1 week');
    expect(kg(4350)).toBe('4.4');
    expect(kg(700)).toBe('0.7');
    expect(familySummary(FAMILY)).toBe('2 adults, 1 teen, 1 child');
    const carrot = CARROT.skus[0];
    const banana = BANANA.skus[0];
    if (!carrot || !banana) throw new Error('fixture');
    expect(suggestionQuantity({ sku: carrot, quantity: 1, grams: 250 })).toBe('250 g');
    expect(suggestionQuantity({ sku: carrot, quantity: 4, grams: 1000 })).toBe('1 kg · 4 × 250 g');
    expect(suggestionQuantity({ sku: banana, quantity: 2, grams: 1200 })).toBe('2 × 6 pcs');
  });
});

describe('PackSelector (design m2-app 05)', () => {
  it('shows each pack with its items and selects the pack items go into', async () => {
    await render(<PackSelector />, { wrapper });
    expect(screen.getByText('3 days')).toBeTruthy();
    expect(screen.getByText('1 item · ₹48')).toBeTruthy();
    expect(screen.getByText('1 week')).toBeTruthy();
    expect(screen.getAllByText('0 items')).toHaveLength(2);
    await fireEvent.press(screen.getByTestId('pack-option-five_day'));
    expect(useCartStore.getState().cart.selected).toBe('five_day');
  });
});

describe('PackStrip (design m2-app 05)', () => {
  it('shows the family meter for the selected pack', async () => {
    await render(<PackStrip onFill={jest.fn()} />, { wrapper });
    expect(screen.getByText('Adding to your 3-day pack · family of 4')).toBeTruthy();
    // 2 × 500 g of tomato against (400 × 3 + 250) × 3 days; fruit 100 × 4 × 3 days.
    expect(screen.getByText('1 / 4.4 kg')).toBeTruthy();
    expect(screen.getByText('0 / 1.2 kg')).toBeTruthy();
    expect(screen.getByTestId('home-fill')).toBeTruthy();
  });

  it('asks for the family when nobody has an age group', async () => {
    mockSession = null;
    await render(<PackStrip onFill={jest.fn()} />, { wrapper });
    expect(screen.getByText('Adding to your 3-day pack')).toBeTruthy();
    expect(screen.queryByTestId('meter-vegetables')).toBeNull();
    await fireEvent.press(screen.getByTestId('pack-add-family'));
    expect(mockPush).toHaveBeenCalledWith('/(tabs)/family');
  });

  it('shows no meter while the suggestion groups are not set', async () => {
    mockConfig = config({ ...ON, fruitCategoryCodes: [] });
    await render(<PackStrip onFill={jest.fn()} />, { wrapper });
    expect(screen.queryByTestId('meter-vegetables')).toBeNull();
    expect(screen.queryByTestId('pack-add-family')).toBeNull();
    expect(screen.queryByTestId('home-fill')).toBeNull();
  });
});

describe('Fill my pack (design m2-app 10, decision 100)', () => {
  it('suggests items until the gaps close and adds the ticked ones to the pack', async () => {
    const onClose = jest.fn();
    await render(<FillPackSheet packType="three_day" visible onClose={onClose} />, { wrapper });
    expect(screen.getByText('Fill your 3-day pack')).toBeTruthy();
    expect(screen.getByText('For 4 members: 2 adults, 1 teen, 1 child')).toBeTruthy();
    expect(screen.getByText('+3.4 kg')).toBeTruthy();
    expect(screen.getByText('to reach 4.4 kg')).toBeTruthy();
    expect(screen.getByText('+1.2 kg')).toBeTruthy();

    // Carrot closes most of the vegetable gap (10 × 250 g, its maximum), banana
    // the fruit gap (2 × 600 g); apple follows unticked. Tomato is already in.
    await screen.findByTestId('fill-item-DEV-CARROT');
    expect(screen.queryByTestId('fill-item-DEV-TOMATO')).toBeNull();
    expect(screen.getByText('2.5 kg · 10 × 250 g')).toBeTruthy();
    expect(screen.getByText('2 × 6 pcs')).toBeTruthy();
    expect(screen.getByTestId('fill-item-DEV-APPLE').props.accessibilityState.checked).toBe(false);
    expect(screen.getByText('Add 2 items · ₹234')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('fill-item-DEV-APPLE'));
    await fireEvent.press(screen.getByTestId('fill-item-DEV-CARROT'));
    expect(screen.getByText('Add 2 items · ₹204')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fill-add'));

    const lines = packLines(useCartStore.getState().cart, 'three_day');
    expect(lines.map((l) => [l.snapshot.productName, l.quantity])).toEqual([
      ['Tomato (DEV)', 2],
      ['Banana (DEV)', 2],
      ['Apple (DEV)', 1],
    ]);
    expect(onClose).toHaveBeenCalled();
    expect(mockFetchCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ businessDate: '2026-12-16', categoryCode: 'veg' }),
      expect.anything(),
    );
  });
});
