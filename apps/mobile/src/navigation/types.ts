import type { ReportName } from '@multishop/shared/api-types';
import type { NavigatorScreenParams } from '@react-navigation/native';

export type HomeStackParams = {
  Home: undefined;
  Notifications: undefined;
};

export type SalesStackParams = {
  SalesList: undefined;
  NewSale: undefined;
  SaleDetail: { id: string };
};

export type StockStackParams = {
  StockList: { lowOnly?: boolean } | undefined;
  ProductStock: { productId: string; locationId: string };
  Transfer: { productId?: string; fromLocationId?: string } | undefined;
};

export type CustomersStackParams = {
  CustomersList: { sort?: 'name' | 'debt' } | undefined;
  CustomerDetail: { id: string };
  CustomerPayment: { id: string };
};

export type MenuStackParams = {
  Menu: undefined;
  ChangePin: undefined;
  Reports: undefined;
  Report: { name: ReportName };
};

export type TabParams = {
  HomeTab: NavigatorScreenParams<HomeStackParams>;
  SalesTab: NavigatorScreenParams<SalesStackParams>;
  StockTab: NavigatorScreenParams<StockStackParams>;
  CustomersTab: NavigatorScreenParams<CustomersStackParams>;
  MenuTab: NavigatorScreenParams<MenuStackParams>;
};
