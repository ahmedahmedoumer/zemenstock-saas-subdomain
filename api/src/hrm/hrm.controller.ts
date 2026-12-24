import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { SaveAttendanceDto, SaveHolidayDto, SaveLeaveDto, SaveLeaveTypeDto, SavePayrollDto, SaveSalariesDto } from './dto/hrm.dto.js';
import { HrmService } from './hrm.service.js';
import { RequiresPermission } from '../access/access.decorators.js';

@RequiresModule('hrm')
@RequiresPermission('hrm')
@Controller('hrm')
export class HrmController {
  constructor(private readonly hrm: HrmService) {}

  @Get('attendance/days')
  attendanceDays() {
    return this.hrm.listAttendance();
  }

  @Get('attendance/records')
  attendanceRecords() {
    return this.hrm.listAttendanceRecords();
  }

  @Get('attendance')
  attendance(@Query('day') day?: string) {
    return this.hrm.attendanceFor(day);
  }

  @Put('attendance')
  @RequiresPermission('hrm', { action: ['create', 'edit'] })
  saveAttendance(@Body() body: SaveAttendanceDto) {
    return this.hrm.saveAttendance(body);
  }

  @Get('holidays')
  holidays() {
    return this.hrm.listHolidays();
  }

  @Post('holidays')
  createHoliday(@Body() body: SaveHolidayDto) {
    return this.hrm.createHoliday(body);
  }

  @Patch('holidays/:id')
  updateHoliday(@Param('id') id: string, @Body() body: SaveHolidayDto) {
    return this.hrm.updateHoliday(id, body);
  }

  @Delete('holidays/:id')
  deleteHoliday(@Param('id') id: string) {
    return this.hrm.deleteHoliday(id);
  }

  @Get('leave-types')
  leaveTypes() {
    return this.hrm.listLeaveTypes();
  }

  @Post('leave-types')
  createLeaveType(@Body() body: SaveLeaveTypeDto) {
    return this.hrm.createLeaveType(body);
  }

  @Patch('leave-types/:id')
  updateLeaveType(@Param('id') id: string, @Body() body: SaveLeaveTypeDto) {
    return this.hrm.updateLeaveType(id, body);
  }

  @Delete('leave-types/:id')
  deleteLeaveType(@Param('id') id: string) {
    return this.hrm.deleteLeaveType(id);
  }

  @Get('leave')
  leave() {
    return this.hrm.listLeave();
  }

  @Post('leave')
  createLeave(@Body() body: SaveLeaveDto) {
    return this.hrm.createLeave(body);
  }

  @Put('leave/:id')
  updateLeave(@Param('id') id: string, @Body() body: SaveLeaveDto) {
    return this.hrm.updateLeave(id, body);
  }

  @Patch('leave/:id')
  decideLeave(@Param('id') id: string, @Body() body: SaveLeaveDto) {
    return this.hrm.decideLeave(id, body);
  }

  @Delete('leave/:id')
  deleteLeave(@Param('id') id: string) {
    return this.hrm.deleteLeave(id);
  }

  @Get('salaries')
  salaries() {
    return this.hrm.listSalaries();
  }

  @Put('salaries')
  @RequiresPermission('hrm', { action: ['create', 'edit'] })
  saveSalaries(@Body() body: SaveSalariesDto) {
    return this.hrm.saveSalaries(body);
  }

  @Get('payroll')
  payroll() {
    return this.hrm.listPayroll();
  }

  @Post('payroll')
  generate(@Body() body: SavePayrollDto) {
    return this.hrm.generatePayroll(body);
  }

  @Get('payslips')
  payslips() {
    return this.hrm.payslips();
  }

  @Get('payroll/report')
  payrollReport(@Query('from') from?: string, @Query('to') to?: string) {
    return this.hrm.payrollReport(from, to);
  }

  @Get('payroll/:id')
  one(@Param('id') id: string) {
    return this.hrm.payroll(id);
  }

  @Post('payroll/:id/pay')
  @RequiresPermission('hrm', { action: 'edit' })
  pay(@Param('id') id: string) {
    return this.hrm.payPayroll(id);
  }

  @Delete('payroll/:id')
  remove(@Param('id') id: string) {
    return this.hrm.deletePayroll(id);
  }
}
