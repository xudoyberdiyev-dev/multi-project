/** Har bir himoyalangan so'rovda guard o'rnatadigan foydalanuvchi konteksti. */
export interface AuthUser {
  userId: string;
  companyId: string;
  permissions: ReadonlySet<string>;
}

export interface AccessTokenPayload {
  sub: string;
  cid: string;
}
