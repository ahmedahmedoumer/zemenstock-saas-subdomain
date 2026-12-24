import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Person } from '../people/entities/person.entity.js';
import { Attendance } from './entities/attendance.entity.js';
import { Holiday } from './entities/holiday.entity.js';
import { LeaveRequest } from './entities/leave-request.entity.js';
import { LeaveType } from './entities/leave-type.entity.js';
import { PayLine } from './entities/pay-line.entity.js';
import { PayRun } from './entities/pay-run.entity.js';
import { StaffPay } from './entities/staff-pay.entity.js';
import { HrmController } from './hrm.controller.js';
import { HrmService } from './hrm.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Attendance, LeaveRequest, LeaveType, Holiday, StaffPay, PayRun, PayLine, Person])],
  controllers: [HrmController],
  providers: [HrmService],
})
export class HrmModule {}
