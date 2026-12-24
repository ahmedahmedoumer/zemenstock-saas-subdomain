import { Allow } from 'class-validator';

export class SaveAttendanceDto {
  @Allow()
  day?: string;

  @Allow()
  lines?: { personId?: string; status?: string; time?: string; clockIn?: string; clockOut?: string }[];
}

export class SaveLeaveDto {
  @Allow()
  personId?: string;

  @Allow()
  from?: string;

  @Allow()
  to?: string;

  @Allow()
  reason?: string;

  @Allow()
  status?: string;

  @Allow()
  leaveTypeId?: string;
}

export class SaveLeaveTypeDto {
  @Allow()
  name?: string;

  @Allow()
  paid?: boolean;

  @Allow()
  maxDays?: number;
}

export class SaveSalariesDto {
  @Allow()
  lines?: { personId?: string; monthlySalary?: number }[];
}

export class SavePayrollDto {
  @Allow()
  month?: string;
}

export class SaveHolidayDto {
  @Allow()
  name?: string;

  @Allow()
  from?: string;

  @Allow()
  to?: string;
}
