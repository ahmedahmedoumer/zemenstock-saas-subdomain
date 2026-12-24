import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Person } from '../people/entities/person.entity.js';
import { AccessController, PermissionGroupsController } from './access.controller.js';
import { AccessGuard } from './access.guard.js';
import { PermissionGroup } from './permission-group.entity.js';
import { PermissionGroupsService } from './permission-groups.service.js';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([PermissionGroup, Person])],
  controllers: [AccessController, PermissionGroupsController],
  providers: [PermissionGroupsService, { provide: APP_GUARD, useClass: AccessGuard }],
  exports: [PermissionGroupsService],
})
export class AccessModule {}
