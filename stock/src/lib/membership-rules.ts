export const accountDisabledMessage = "This account is switched off. Ask the owner of the stock to turn it on.";

/** The staff record that goes with a membership, matched by email as the API does it. */
export const staffOfMembership = `left join people p on p."tenantId" = m."tenantId" and p.role = 'user' and lower(trim(p.email)) = lower(trim(u.email))`;
