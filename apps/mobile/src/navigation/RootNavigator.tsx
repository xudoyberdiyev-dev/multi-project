import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  DefaultTheme,
  NavigationContainer,
  useNavigationContainerRef,
  type Theme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useLock } from '../lock/lock-context';
import { usePushNotifications } from '../push/usePush';
import { CustomerDetailScreen } from '../screens/customers/CustomerDetailScreen';
import { CustomerPaymentScreen } from '../screens/customers/CustomerPaymentScreen';
import { CustomersListScreen } from '../screens/customers/CustomersListScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { NotificationsScreen } from '../screens/home/NotificationsScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { PinSetupScreen } from '../screens/lock/PinSetupScreen';
import { PinUnlockScreen } from '../screens/lock/PinUnlockScreen';
import { ChangePinScreen } from '../screens/menu/ChangePinScreen';
import { MenuScreen } from '../screens/menu/MenuScreen';
import { ReportScreen } from '../screens/menu/ReportScreen';
import { ReportsScreen } from '../screens/menu/ReportsScreen';
import { NewSaleScreen } from '../screens/sales/NewSaleScreen';
import { SaleDetailScreen } from '../screens/sales/SaleDetailScreen';
import { SalesListScreen } from '../screens/sales/SalesListScreen';
import { ProductStockScreen } from '../screens/stock/ProductStockScreen';
import { StockListScreen } from '../screens/stock/StockListScreen';
import { TransferScreen } from '../screens/stock/TransferScreen';
import { colors, space } from '../theme';
import { Button, ErrorView, Loading, Txt } from '../ui/components';
import { visibleTabs, type TabKey } from './tabs';
import type {
  CustomersStackParams,
  HomeStackParams,
  MenuStackParams,
  SalesStackParams,
  StockStackParams,
  TabParams,
} from './types';

const Tab = createBottomTabNavigator<TabParams>();
const HomeStack = createNativeStackNavigator<HomeStackParams>();
const SalesStack = createNativeStackNavigator<SalesStackParams>();
const StockStack = createNativeStackNavigator<StockStackParams>();
const CustomersStack = createNativeStackNavigator<CustomersStackParams>();
const MenuStack = createNativeStackNavigator<MenuStackParams>();

const theme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.bg,
    card: colors.card,
    text: colors.text,
    border: colors.border,
  },
};

function HomeTab() {
  const { t } = useI18n();
  return (
    <HomeStack.Navigator>
      <HomeStack.Screen
        name="Home"
        component={HomeScreen}
        options={{ title: t('dashboard.title') }}
      />
      <HomeStack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ title: t('dashboard.notifications') }}
      />
    </HomeStack.Navigator>
  );
}

function SalesTab() {
  const { t } = useI18n();
  return (
    <SalesStack.Navigator>
      <SalesStack.Screen
        name="SalesList"
        component={SalesListScreen}
        options={{ title: t('sales.title') }}
      />
      <SalesStack.Screen
        name="NewSale"
        component={NewSaleScreen}
        options={{ title: t('sales.new') }}
      />
      <SalesStack.Screen
        name="SaleDetail"
        component={SaleDetailScreen}
        options={{ title: t('sales.detail') }}
      />
    </SalesStack.Navigator>
  );
}

function StockTab() {
  const { t } = useI18n();
  return (
    <StockStack.Navigator>
      <StockStack.Screen
        name="StockList"
        component={StockListScreen}
        options={{ title: t('stock.title') }}
      />
      <StockStack.Screen
        name="ProductStock"
        component={ProductStockScreen}
        options={{ title: t('stock.productDetail') }}
      />
      <StockStack.Screen
        name="Transfer"
        component={TransferScreen}
        options={{ title: t('stock.transferTitle') }}
      />
    </StockStack.Navigator>
  );
}

function CustomersTab() {
  const { t } = useI18n();
  return (
    <CustomersStack.Navigator>
      <CustomersStack.Screen
        name="CustomersList"
        component={CustomersListScreen}
        options={{ title: t('customers.title') }}
      />
      <CustomersStack.Screen
        name="CustomerDetail"
        component={CustomerDetailScreen}
        options={{ title: t('common.customer') }}
      />
      <CustomersStack.Screen
        name="CustomerPayment"
        component={CustomerPaymentScreen}
        options={{ title: t('customers.paymentTitle') }}
      />
    </CustomersStack.Navigator>
  );
}

function MenuTab() {
  const { t } = useI18n();
  return (
    <MenuStack.Navigator>
      <MenuStack.Screen name="Menu" component={MenuScreen} options={{ title: t('menu.title') }} />
      <MenuStack.Screen
        name="ChangePin"
        component={ChangePinScreen}
        options={{ title: t('menu.changePin') }}
      />
      <MenuStack.Screen
        name="Reports"
        component={ReportsScreen}
        options={{ title: t('reports.title') }}
      />
      <MenuStack.Screen
        name="Report"
        component={ReportScreen}
        options={{ title: t('reports.title') }}
      />
    </MenuStack.Navigator>
  );
}

const TAB_SCREENS: Record<
  TabKey,
  { name: keyof TabParams; component: () => React.JSX.Element; icon: string }
> = {
  home: { name: 'HomeTab', component: HomeTab, icon: '⌂' },
  sales: { name: 'SalesTab', component: SalesTab, icon: '¤' },
  stock: { name: 'StockTab', component: StockTab, icon: '▦' },
  customers: { name: 'CustomersTab', component: CustomersTab, icon: '☺' },
  menu: { name: 'MenuTab', component: MenuTab, icon: '☰' },
};

/** Pastki tablar: faqat /me huquqlari ruxsat bergan bo'limlar ko'rinadi. */
export function MainTabs() {
  const { t } = useI18n();
  const session = useSession();
  const keys = visibleTabs(session.me);
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.text3,
      }}
    >
      {keys.map((key) => {
        const tab = TAB_SCREENS[key];
        return (
          <Tab.Screen
            key={key}
            name={tab.name}
            component={tab.component}
            options={{
              title: t(`nav.${key}`),
              tabBarButtonTestID: `tab-${key}`,
              tabBarIcon: ({ color }) => <Text style={[styles.icon, { color }]}>{tab.icon}</Text>,
            }}
          />
        );
      })}
    </Tab.Navigator>
  );
}

function StartError() {
  const { t } = useI18n();
  const session = useSession();
  return (
    <SafeAreaView style={styles.full}>
      <View style={styles.center}>
        <Txt variant="h2">{t('auth.startError')}</Txt>
        <ErrorView error={session.error} onRetry={() => void session.reload()} />
        <Button title={t('auth.logout')} variant="ghost" onPress={() => void session.logout()} />
      </View>
    </SafeAreaView>
  );
}

/**
 * Ildiz: sessiya yo'q → Kirish; PIN yo'q → PIN o'rnatish; aks holda tablar. Qulflanganda PIN ekrani
 * tablar USTIDA chiqadi (navigatsiya holati, yarim to'ldirilgan savdo saqlanadi).
 */
export function RootNavigator() {
  const session = useSession();
  const lock = useLock();
  const navRef = useNavigationContainerRef<TabParams>();
  const onNavReady = usePushNotifications(navRef);

  if (session.status === 'loading') return <Loading />;
  if (session.status === 'error') return <StartError />;
  if (session.status === 'signedOut') return <LoginScreen />;
  if (lock.pinState === 'loading') return <Loading />;
  if (lock.pinState === 'none') return <PinSetupScreen />;

  return (
    <View style={styles.full}>
      <NavigationContainer theme={theme} ref={navRef} onReady={onNavReady}>
        <MainTabs />
      </NavigationContainer>
      {lock.locked ? (
        <View style={StyleSheet.absoluteFill} testID="lock-overlay">
          <PinUnlockScreen />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.md },
  icon: { fontSize: 20 },
});
