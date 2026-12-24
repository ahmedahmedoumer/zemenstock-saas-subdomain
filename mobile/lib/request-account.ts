let accountId: string | null = null;

/** Says whose app this is, so the server can tell a login that ran out from an account that was switched off. */
export function setRequestAccount(userId: string | null) {
  accountId = userId;
}

export function requestAccount() {
  return accountId;
}
