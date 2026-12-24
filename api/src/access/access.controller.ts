import { Body, Controller, Delete, Get, Header, Param, Patch, Post } from '@nestjs/common';
import { AnyMember, RequiresPermission } from './access.decorators.js';
import { blankPermissions } from './catalog.js';
import { currentAccess } from './context.js';
import { CreatePermissionGroupDto, UpdatePermissionGroupDto } from './dto/permission-group.dto.js';
import { PermissionGroupsService } from './permission-groups.service.js';

@AnyMember()
@Controller('access')
export class AccessController {
  /** What the signed-in person may do. The apps draw their menus from this. */
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me() {
    const access = currentAccess();
    if (!access) return { owner: false, actorId: null, permissions: blankPermissions(false), allWarehouses: false, warehouseIds: [] };
    return {
      owner: access.owner,
      actorId: access.personId ?? access.userId,
      permissions: access.permissions,
      allWarehouses: access.allWarehouses,
      warehouseIds: access.warehouseIds,
    };
  }
}

@RequiresPermission('user-role', { readable: true })
@Controller('permission-groups')
export class PermissionGroupsController {
  constructor(private readonly groups: PermissionGroupsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  findAll() {
    return this.groups.findAll();
  }

  @Post()
  create(@Body() body: CreatePermissionGroupDto) {
    return this.groups.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdatePermissionGroupDto) {
    return this.groups.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.groups.remove(id);
  }
}
