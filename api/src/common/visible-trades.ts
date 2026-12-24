import type { PermissionModule } from '../access/catalog.js';
import { limitedAccess } from '../access/context.js';
import { allows } from '../access/policy.js';
import type { TradesQueryDto } from './dto/trades-query.dto.js';
import { pageResult, resolvePagination, wantsPage, type PageResult } from './pagination.js';
import type { TradeListQuery, TradeView } from './trade.engine.js';

/** Lists sales or purchases with this person's limits applied by the database, so the total counts only their rows. */
export async function visibleTrades(
  module: PermissionModule,
  query: TradesQueryDto,
  load: (query: TradeListQuery) => Promise<TradeView[] | PageResult<TradeView>>,
) {
  const access = limitedAccess();
  if (!access) return load(query);
  if (!allows(access, module, 'open')) {
    const { page, limit } = resolvePagination(query);
    return wantsPage(query) ? pageResult<TradeView>([], 0, page, limit) : [];
  }
  return load({
    ...query,
    onlyWarehouses: access.allWarehouses ? undefined : access.warehouseIds,
    // Records made before the login had a People record carry the login's own id.
    onlyCreators: allows(access, 'view-others', 'view')
      ? undefined
      : [access.personId, access.userId].filter((id): id is string => Boolean(id)),
  });
}
