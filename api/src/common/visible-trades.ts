import type { PermissionModule } from '../access/catalog.js';
import { limitedAccess } from '../access/context.js';
import { visibleRows } from '../access/policy.js';
import type { TradesQueryDto } from './dto/trades-query.dto.js';
import { pageResult, resolvePagination, wantsPage, type PageResult } from './pagination.js';
import type { TradeView } from './trade.engine.js';

/** Pages a trade list after dropping what this person may not see, so the total counts only their rows. */
export async function visibleTrades(
  module: PermissionModule,
  query: TradesQueryDto,
  load: (query: TradesQueryDto) => Promise<TradeView[] | PageResult<TradeView>>,
) {
  if (!limitedAccess()) return load(query);
  const loaded = await load({ ...query, page: undefined, limit: undefined });
  const rows = visibleRows(module, Array.isArray(loaded) ? loaded : loaded.items);
  if (!wantsPage(query)) return rows;
  const { page, limit, skip } = resolvePagination(query);
  return pageResult(rows.slice(skip, skip + limit), rows.length, page, limit);
}
