import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Between, DataSource, In, Repository } from 'typeorm';
import { currentActor } from '../common/actor.js';
import { iso, round2 } from '../common/money.js';
import { Person } from '../people/entities/person.entity.js';
import { SaveAttendanceDto, SaveHolidayDto, SaveLeaveDto, SaveLeaveTypeDto, SavePayrollDto, SaveSalariesDto } from './dto/hrm.dto.js';
import { Attendance } from './entities/attendance.entity.js';
import { Holiday } from './entities/holiday.entity.js';
import { LeaveRequest } from './entities/leave-request.entity.js';
import { LeaveType } from './entities/leave-type.entity.js';
import { PayLine } from './entities/pay-line.entity.js';
import { PayRun } from './entities/pay-run.entity.js';
import { StaffPay } from './entities/staff-pay.entity.js';
import { ATTENDANCE_STATUSES, AttendanceStatus, daysInMonth, eachDay, marksForPay, planPay, statusOnHoliday, unpaidLeaveDays } from './pay.js';

function dayOrThrow(value: unknown, label: string) {
  const day = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new BadRequestException(`Enter the ${label}.`);
  return day;
}

function monthOrThrow(value: unknown) {
  const month = typeof value === 'string' ? value.slice(0, 7) : '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('Enter the pay month.');
  return month;
}

function statusOrThrow(value: unknown): AttendanceStatus {
  if (typeof value === 'string' && (ATTENDANCE_STATUSES as readonly string[]).includes(value)) return value as AttendanceStatus;
  throw new BadRequestException('Choose present, absent, leave, or half day.');
}

function timeOrNull(value: unknown) {
  if (value == null || value === '') return null;
  if (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return value;
  throw new BadRequestException('Enter the time.');
}

function maxDaysOrThrow(value: unknown) {
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 366) throw new BadRequestException('Enter the maximum days.');
  return days;
}

function clockOf(row: { clockIn?: string | null; clockOut?: string | null; time?: string | null }) {
  return { clockIn: row.clockIn ?? row.time ?? null, clockOut: row.clockOut ?? null };
}

@Injectable()
export class HrmService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Attendance)
    private readonly attendance: Repository<Attendance>,
    @InjectRepository(LeaveRequest)
    private readonly leave: Repository<LeaveRequest>,
    @InjectRepository(LeaveType)
    private readonly leaveTypes: Repository<LeaveType>,
    @InjectRepository(Holiday)
    private readonly holidays: Repository<Holiday>,
    @InjectRepository(StaffPay)
    private readonly salaries: Repository<StaffPay>,
    @InjectRepository(PayRun)
    private readonly runs: Repository<PayRun>,
    @InjectRepository(PayLine)
    private readonly lines: Repository<PayLine>,
  ) {}

  private async holidayNames() {
    const rows = await this.holidays.find();
    return new Map(rows.map((row) => [row.day, row.name]));
  }

  async listHolidays() {
    const rows = await this.holidays.find({ order: { day: 'DESC' } });
    return rows.map((row) => ({ id: row.id, day: row.day, name: row.name }));
  }

  async createHoliday(body: SaveHolidayDto) {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) throw new BadRequestException('Enter the holiday name.');
    const from = dayOrThrow(body.from, 'start date');
    const to = body.to ? dayOrThrow(body.to, 'end date') : from;
    if (to < from) throw new BadRequestException('The end date is before the start date.');
    const days = eachDay(from, to);
    if (!days.length) throw new BadRequestException('Enter the holiday date.');
    const existing = await this.holidays.find({ where: { day: In(days) } });
    const byDay = new Map(existing.map((row) => [row.day, row]));
    const now = new Date();
    const saved = await this.holidays.save(
      days.map((day) => {
        const row = byDay.get(day);
        if (row) {
          row.name = name;
          return row;
        }
        return this.holidays.create({ id: randomUUID(), day, name, createdAt: now });
      }),
    );
    return saved
      .map((row) => ({ id: row.id, day: row.day, name: row.name }))
      .sort((left, right) => (left.day < right.day ? 1 : -1));
  }

  async updateHoliday(id: string, body: SaveHolidayDto) {
    const row = await this.holidays.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Holiday not found');
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : row.name;
    if (!name) throw new BadRequestException('Enter the holiday name.');
    const day = body.from ? dayOrThrow(body.from, 'holiday date') : row.day;
    if (day !== row.day) {
      const taken = await this.holidays.findOne({ where: { day } });
      if (taken) throw new BadRequestException('That holiday date already exists.');
    }
    row.name = name;
    row.day = day;
    await this.holidays.save(row);
    return { id: row.id, day: row.day, name: row.name };
  }

  async deleteHoliday(id: string) {
    const row = await this.holidays.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Holiday not found');
    await this.holidays.delete({ id });
    return { ok: true as const };
  }

  async listAttendance() {
    const [marks, holidayNames] = await Promise.all([this.attendance.find({ order: { day: 'DESC' } }), this.holidayNames()]);
    const days = new Map<string, { day: string; present: number; absent: number; leave: number; half: number; marked: number; holiday: string | null }>();
    for (const mark of marks) {
      const holiday = holidayNames.get(mark.day) ?? null;
      const row = days.get(mark.day) ?? { day: mark.day, present: 0, absent: 0, leave: 0, half: 0, marked: 0, holiday };
      row.marked += 1;
      const status = statusOnHoliday(mark.status, Boolean(holiday));
      if (status === 'present') row.present += 1;
      else if (status === 'absent') row.absent += 1;
      else if (status === 'leave') row.leave += 1;
      else row.half += 1;
      days.set(mark.day, row);
    }
    return [...days.values()].sort((left, right) => (left.day < right.day ? 1 : -1));
  }

  async listAttendanceRecords() {
    const [marks, people] = await Promise.all([this.attendance.find({ order: { day: 'DESC' } }), this.staff()]);
    const names = new Map(people.map((person) => [person.id, person.name]));
    return marks
      .map((mark) => {
        const clock = clockOf(mark);
        return {
          id: mark.id,
          day: mark.day,
          personId: mark.personId,
          personName: names.get(mark.personId) ?? 'User',
          status: mark.status,
          clockIn: clock.clockIn,
          clockOut: clock.clockOut,
        };
      })
      .sort((left, right) => {
        if (left.day !== right.day) return left.day < right.day ? 1 : -1;
        return left.personName.localeCompare(right.personName);
      });
  }

  async attendanceFor(dayValue: unknown) {
    const day = dayOrThrow(dayValue, 'attendance date');
    const [people, marks, holiday] = await Promise.all([
      this.staff(),
      this.attendance.find({ where: { day } }),
      this.holidays.findOne({ where: { day } }),
    ]);
    const byPerson = new Map(marks.map((row) => [row.personId, row]));
    return {
      day,
      holiday: holiday?.name ?? null,
      rows: people.map((person) => {
        const mark = byPerson.get(person.id);
        const clock = clockOf(mark ?? {});
        return {
          personId: person.id,
          personName: person.name,
          status: statusOnHoliday(mark?.status ?? 'present', Boolean(holiday)),
          clockIn: clock.clockIn,
          clockOut: clock.clockOut,
        };
      }),
    };
  }

  async saveAttendance(body: SaveAttendanceDto) {
    const day = dayOrThrow(body.day, 'attendance date');
    const lines = Array.isArray(body.lines) ? body.lines : [];
    if (!lines.length) throw new BadRequestException('Choose who attended.');
    const people = await this.staff();
    const allowed = new Set(people.map((person) => person.id));
    const seen = new Set<string>();
    const prepared = lines.map((line) => {
      const personId = typeof line?.personId === 'string' ? line.personId : '';
      if (!allowed.has(personId) || seen.has(personId)) throw new BadRequestException('Choose a user.');
      seen.add(personId);
      const clockIn = line.clockIn !== undefined ? timeOrNull(line.clockIn) : line.time === undefined ? undefined : timeOrNull(line.time);
      const clockOut = line.clockOut === undefined ? undefined : timeOrNull(line.clockOut);
      if (clockIn && clockOut && clockOut < clockIn) throw new BadRequestException('Clock out has to be after clock in.');
      return { personId, status: statusOrThrow(line.status), clockIn, clockOut };
    });
    const existing = await this.attendance.find({ where: { day } });
    const byPerson = new Map(existing.map((row) => [row.personId, row]));
    const now = new Date();
    const actor = currentActor();
    await this.attendance.save(
      prepared.map((line) => {
        const row = byPerson.get(line.personId);
        if (row) {
          row.status = line.status;
          if (line.clockIn !== undefined) {
            row.clockIn = line.clockIn;
            row.time = line.clockIn;
          }
          if (line.clockOut !== undefined) row.clockOut = line.clockOut;
          return row;
        }
        return this.attendance.create({
          id: randomUUID(),
          personId: line.personId,
          day,
          status: line.status,
          time: line.clockIn ?? null,
          clockIn: line.clockIn ?? null,
          clockOut: line.clockOut ?? null,
          createdAt: now,
          createdById: actor,
        });
      }),
    );
    return this.attendanceFor(day);
  }

  async listLeave() {
    const [rows, people] = await Promise.all([this.leave.find({ order: { createdAt: 'DESC' } }), this.staff()]);
    const names = new Map(people.map((person) => [person.id, person.name]));
    return rows.map((row) => ({
      id: row.id,
      personId: row.personId,
      personName: names.get(row.personId) ?? 'User',
      from: row.startDay,
      to: row.endDay,
      reason: row.reason,
      leaveTypeId: row.leaveTypeId,
      leaveTypeName: row.leaveTypeName,
      paid: row.paid !== false,
      status: row.status,
      createdAt: iso(row.createdAt),
    }));
  }

  async listLeaveTypes() {
    const rows = await this.leaveTypes.find({ order: { name: 'ASC' } });
    if (rows.length) return rows.map((row) => this.presentLeaveType(row));
    const now = new Date();
    const seeded = await this.leaveTypes.save([
      this.leaveTypes.create({ id: randomUUID(), name: 'Annual leave', paid: true, maxDays: 30, createdAt: now }),
      this.leaveTypes.create({ id: randomUUID(), name: 'Sick leave', paid: true, maxDays: 14, createdAt: now }),
      this.leaveTypes.create({ id: randomUUID(), name: 'Unpaid leave', paid: false, maxDays: 30, createdAt: now }),
    ]);
    return seeded.map((row) => this.presentLeaveType(row)).sort((a, b) => a.name.localeCompare(b.name));
  }

  async createLeaveType(body: SaveLeaveTypeDto) {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
    if (name.length < 2) throw new BadRequestException('Enter a leave type name.');
    const existing = await this.leaveTypes.find();
    if (existing.some((row) => row.name.toLowerCase() === name.toLowerCase())) {
      throw new BadRequestException('That leave type already exists.');
    }
    const row = await this.leaveTypes.save(
      this.leaveTypes.create({
        id: randomUUID(),
        name,
        paid: body.paid !== false,
        maxDays: body.maxDays == null ? 30 : maxDaysOrThrow(body.maxDays),
        createdAt: new Date(),
      }),
    );
    return this.presentLeaveType(row);
  }

  async updateLeaveType(id: string, body: SaveLeaveTypeDto) {
    const row = await this.leaveTypes.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Leave type not found');
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : row.name;
    if (name.length < 2) throw new BadRequestException('Enter a leave type name.');
    const existing = await this.leaveTypes.find();
    if (existing.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) {
      throw new BadRequestException('That leave type already exists.');
    }
    row.name = name;
    if (body.paid !== undefined) row.paid = body.paid !== false;
    if (body.maxDays !== undefined) row.maxDays = maxDaysOrThrow(body.maxDays);
    await this.leaveTypes.save(row);
    return this.presentLeaveType(row);
  }

  async deleteLeaveType(id: string) {
    const row = await this.leaveTypes.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Leave type not found');
    const used = await this.leave.count({ where: { leaveTypeId: id } });
    if (used) throw new BadRequestException('This leave type is used by a leave request.');
    await this.leaveTypes.delete({ id });
    return { ok: true };
  }

  private presentLeaveType(row: LeaveType) {
    return { id: row.id, name: row.name, paid: row.paid !== false, maxDays: row.maxDays || 30, createdAt: iso(row.createdAt) };
  }

  async createLeave(body: SaveLeaveDto) {
    const personId = typeof body.personId === 'string' ? body.personId : '';
    const people = await this.staff();
    if (!people.some((person) => person.id === personId)) throw new BadRequestException('Choose a user.');
    const from = dayOrThrow(body.from, 'start date');
    const to = dayOrThrow(body.to, 'end date');
    if (from > to) throw new BadRequestException('The end date has to be on or after the start date.');
    const span = eachDay(from, to).length;
    if (span > 62) throw new BadRequestException('Leave can cover up to 62 days.');
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 2 || reason.length > 500) throw new BadRequestException('Enter a reason.');
    let leaveTypeId: string | null = null;
    let leaveTypeName: string | null = null;
    let paid = true;
    if (typeof body.leaveTypeId === 'string' && body.leaveTypeId) {
      const type = await this.leaveTypes.findOne({ where: { id: body.leaveTypeId ?? '' } });
      if (!type) throw new BadRequestException('Choose a leave type.');
      const maxDays = type.maxDays || 30;
      if (span > maxDays) throw new BadRequestException(`This leave type allows up to ${maxDays} days.`);
      leaveTypeId = type.id;
      leaveTypeName = type.name;
      paid = type.paid !== false;
    }
    const row = await this.leave.save(
      this.leave.create({
        id: randomUUID(),
        personId,
        startDay: from,
        endDay: to,
        reason,
        leaveTypeId,
        leaveTypeName,
        paid,
        status: 'pending',
        createdAt: new Date(),
        decidedAt: null,
        createdById: currentActor(),
      }),
    );
    return (await this.listLeave()).find((item) => item.id === row.id);
  }

  async updateLeave(id: string, body: SaveLeaveDto) {
    const row = await this.leave.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Leave not found');
    if (row.status !== 'pending') throw new BadRequestException('Only a pending leave request can be edited.');
    const personId = typeof body.personId === 'string' ? body.personId : row.personId;
    const people = await this.staff();
    if (!people.some((person) => person.id === personId)) throw new BadRequestException('Choose a user.');
    const from = body.from ? dayOrThrow(body.from, 'start date') : row.startDay;
    const to = body.to ? dayOrThrow(body.to, 'end date') : row.endDay;
    if (from > to) throw new BadRequestException('The end date has to be on or after the start date.');
    const span = eachDay(from, to).length;
    if (span > 62) throw new BadRequestException('Leave can cover up to 62 days.');
    const reason = typeof body.reason === 'string' ? body.reason.trim() : row.reason;
    if (reason.length < 2 || reason.length > 500) throw new BadRequestException('Enter a reason.');
    const leaveTypeId = typeof body.leaveTypeId === 'string' && body.leaveTypeId ? body.leaveTypeId : row.leaveTypeId;
    if (leaveTypeId) {
      const type = await this.leaveTypes.findOne({ where: { id: leaveTypeId } });
      if (!type) throw new BadRequestException('Choose a leave type.');
      const maxDays = type.maxDays || 30;
      if (span > maxDays) throw new BadRequestException(`This leave type allows up to ${maxDays} days.`);
      row.leaveTypeId = type.id;
      row.leaveTypeName = type.name;
      row.paid = type.paid !== false;
    }
    row.personId = personId;
    row.startDay = from;
    row.endDay = to;
    row.reason = reason;
    await this.leave.save(row);
    return (await this.listLeave()).find((item) => item.id === row.id);
  }

  async decideLeave(id: string, body: SaveLeaveDto) {
    const row = await this.leave.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Leave not found');
    if (row.status !== 'pending') throw new BadRequestException('This leave is already decided.');
    if (body.status !== 'approved' && body.status !== 'rejected') throw new BadRequestException('Choose approve or reject.');
    row.status = body.status;
    row.decidedAt = new Date();
    await this.leave.save(row);
    if (body.status === 'approved') await this.markLeaveDays(row.personId, row.startDay, row.endDay);
    return (await this.listLeave()).find((item) => item.id === row.id);
  }

  async deleteLeave(id: string) {
    const row = await this.leave.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Leave not found');
    if (row.status === 'approved') throw new BadRequestException('Approved leave stays on the attendance board. Change those days there.');
    await this.leave.delete({ id });
    return { ok: true };
  }

  async listSalaries() {
    const [people, rows] = await Promise.all([this.staff(), this.salaries.find()]);
    const amounts = new Map(rows.map((row) => [row.personId, row.monthlySalary]));
    return people.map((person) => ({
      personId: person.id,
      personName: person.name,
      monthlySalary: amounts.get(person.id) ?? 0,
    }));
  }

  async saveSalaries(body: SaveSalariesDto) {
    const lines = Array.isArray(body.lines) ? body.lines : [];
    if (!lines.length) throw new BadRequestException('Enter a salary.');
    const people = await this.staff();
    const allowed = new Set(people.map((person) => person.id));
    const existing = await this.salaries.find();
    const byPerson = new Map(existing.map((row) => [row.personId, row]));
    const seen = new Set<string>();
    const prepared = lines.map((line) => {
      const personId = typeof line?.personId === 'string' ? line.personId : '';
      if (!allowed.has(personId) || seen.has(personId)) throw new BadRequestException('Choose a user.');
      seen.add(personId);
      const monthlySalary = round2(Number(line.monthlySalary));
      if (!Number.isFinite(monthlySalary) || monthlySalary < 0 || monthlySalary > 100000000) {
        throw new BadRequestException('Enter the monthly salary as 0 or more.');
      }
      const row = byPerson.get(personId);
      if (row) {
        row.monthlySalary = monthlySalary;
        return row;
      }
      return this.salaries.create({ id: randomUUID(), personId, monthlySalary });
    });
    await this.salaries.save(prepared);
    return this.listSalaries();
  }

  async listPayroll() {
    const [runs, lines] = await Promise.all([this.runs.find({ order: { month: 'DESC' } }), this.lines.find()]);
    return runs.map((run) => {
      const own = lines.filter((line) => line.runId === run.id);
      return {
        id: run.id,
        month: run.month,
        status: run.status,
        staffCount: own.length,
        totalNet: round2(own.reduce((sum, line) => sum + Number(line.netPay), 0)),
        createdAt: iso(run.createdAt),
        paidAt: run.paidAt ? iso(run.paidAt) : null,
      };
    });
  }

  async payroll(id: string) {
    const run = await this.runs.findOne({ where: { id } });
    if (!run) throw new NotFoundException('Payroll not found');
    const lines = await this.lines.find({ where: { runId: id }, order: { personName: 'ASC' } });
    return this.presentRun(run, lines);
  }

  async generatePayroll(body: SavePayrollDto) {
    const month = monthOrThrow(body.month);
    const existing = await this.runs.findOne({ where: { month } });
    if (existing?.status === 'paid') throw new BadRequestException('This month is already paid.');
    const days = daysInMonth(month);
    const end = `${month}-${String(days).padStart(2, '0')}`;
    const [people, payRows, marks, monthHolidays, unpaidLeave] = await Promise.all([
      this.staff(),
      this.salaries.find(),
      this.attendance.find({ where: { day: Between(`${month}-01`, end) } }),
      this.holidays.find({ where: { day: Between(`${month}-01`, end) } }),
      this.leave.find({ where: { status: 'approved', paid: false } }),
    ]);
    const holidayDays = new Set(monthHolidays.map((holiday) => holiday.day));
    const names = new Map(people.map((person) => [person.id, person.name]));
    const paidStaff = payRows.filter((row) => names.has(row.personId) && Number(row.monthlySalary) > 0);
    if (!paidStaff.length) throw new BadRequestException('Set a monthly salary for at least one user before generating payroll.');
    const now = new Date();
    const runId = existing?.id ?? randomUUID();
    await this.dataSource.transaction(async (manager) => {
      if (!existing) {
        await manager.save(
          manager.create(PayRun, {
            id: runId,
            month,
            status: 'draft',
            createdAt: now,
            paidAt: null,
            createdById: currentActor(),
          }),
        );
      }
      await manager.delete(PayLine, { runId });
      await manager.save(
        PayLine,
        paidStaff.map((row) => {
          const personMarks = marks.filter((mark) => mark.personId === row.personId);
          const own = marksForPay(personMarks, holidayDays);
          const pay = planPay({
            month,
            salary: row.monthlySalary,
            marks: own,
            unpaidLeaveDays: unpaidLeaveDays({
              month,
              marks: personMarks,
              holidays: holidayDays,
              ranges: unpaidLeave.filter((item) => item.personId === row.personId).map((item) => ({ from: item.startDay, to: item.endDay })),
            }),
          });
          return manager.create(PayLine, {
            id: randomUUID(),
            runId,
            personId: row.personId,
            personName: names.get(row.personId) ?? 'User',
            salary: pay.salary,
            days: pay.days,
            presentDays: pay.present,
            absentDays: pay.absent,
            leaveDays: pay.leave,
            halfDays: pay.half,
            unpaidDays: pay.unpaid,
            deduction: pay.deduction,
            netPay: pay.net,
          });
        }),
      );
    });
    return this.payroll(runId);
  }

  async payPayroll(id: string) {
    const run = await this.runs.findOne({ where: { id } });
    if (!run) throw new NotFoundException('Payroll not found');
    if (run.status === 'paid') throw new BadRequestException('This payroll is already paid.');
    const count = await this.lines.count({ where: { runId: id } });
    if (!count) throw new BadRequestException('Generate the payroll before marking it paid.');
    run.status = 'paid';
    run.paidAt = new Date();
    await this.runs.save(run);
    return this.payroll(id);
  }

  async deletePayroll(id: string) {
    const run = await this.runs.findOne({ where: { id } });
    if (!run) throw new NotFoundException('Payroll not found');
    if (run.status === 'paid') throw new BadRequestException('A paid payroll stays on the payslips.');
    await this.dataSource.transaction(async (manager) => {
      await manager.delete(PayLine, { runId: id });
      await manager.delete(PayRun, { id });
    });
    return { ok: true };
  }

  async payslips() {
    const [runs, lines] = await Promise.all([
      this.runs.find({ where: { status: 'paid' }, order: { month: 'DESC' } }),
      this.lines.find({ order: { personName: 'ASC' } }),
    ]);
    const byRun = new Map(runs.map((run) => [run.id, run]));
    return lines
      .filter((line) => byRun.has(line.runId))
      .map((line) => {
        const run = byRun.get(line.runId)!;
        return {
          id: line.id,
          runId: run.id,
          month: run.month,
          paidAt: run.paidAt ? iso(run.paidAt) : null,
          personId: line.personId,
          personName: line.personName,
          salary: line.salary,
          days: line.days,
          presentDays: line.presentDays,
          absentDays: line.absentDays,
          leaveDays: line.leaveDays,
          halfDays: line.halfDays,
          unpaidDays: line.unpaidDays,
          deduction: line.deduction,
          netPay: line.netPay,
        };
      });
  }

  private async staff() {
    return this.dataSource.getRepository(Person).find({ where: { role: 'user' }, order: { name: 'ASC' } });
  }

  private async markLeaveDays(personId: string, from: string, to: string) {
    const days = eachDay(from, to);
    const existing = await this.attendance.find({ where: { personId, day: Between(from, to) } });
    const byDay = new Map(existing.map((row) => [row.day, row]));
    const now = new Date();
    const actor = currentActor();
    await this.attendance.save(
      days.map((day) => {
        const row = byDay.get(day);
        if (row) {
          row.status = 'leave';
          return row;
        }
        return this.attendance.create({
          id: randomUUID(),
          personId,
          day,
          status: 'leave',
          createdAt: now,
          createdById: actor,
        });
      }),
    );
  }

  async payrollReport(fromValue: unknown, toValue: unknown) {
    const from = dayOrThrow(fromValue, 'start date');
    const to = dayOrThrow(toValue, 'end date');
    if (to < from) throw new BadRequestException('The end date is before the start date.');
    const fromMonth = from.slice(0, 7);
    const toMonth = to.slice(0, 7);
    const runs = (await this.runs.find({ order: { month: 'DESC' } })).filter((run) => run.month >= fromMonth && run.month <= toMonth);
    const lines = runs.length ? await this.lines.find({ where: { runId: In(runs.map((run) => run.id)) }, order: { personName: 'ASC' } }) : [];
    const byRun = new Map(runs.map((run) => [run.id, run]));
    return lines
      .map((line) => {
        const run = byRun.get(line.runId);
        return {
          id: line.id,
          month: run?.month ?? '',
          status: run?.status ?? 'draft',
          personName: line.personName,
          salary: Number(line.salary),
          days: line.days,
          presentDays: line.presentDays,
          absentDays: line.absentDays,
          leaveDays: line.leaveDays,
          halfDays: line.halfDays,
          unpaidDays: Number(line.unpaidDays),
          deduction: Number(line.deduction),
          netPay: Number(line.netPay),
        };
      })
      .sort((left, right) => (left.month === right.month ? left.personName.localeCompare(right.personName) : left.month < right.month ? 1 : -1));
  }

  private presentRun(run: PayRun, lines: PayLine[]) {
    return {
      id: run.id,
      month: run.month,
      status: run.status,
      createdAt: iso(run.createdAt),
      paidAt: run.paidAt ? iso(run.paidAt) : null,
      totalNet: round2(lines.reduce((sum, line) => sum + Number(line.netPay), 0)),
      lines: lines.map((line) => ({
        id: line.id,
        personId: line.personId,
        personName: line.personName,
        salary: line.salary,
        days: line.days,
        presentDays: line.presentDays,
        absentDays: line.absentDays,
        leaveDays: line.leaveDays,
        halfDays: line.halfDays,
        unpaidDays: line.unpaidDays,
        deduction: line.deduction,
        netPay: line.netPay,
      })),
    };
  }
}
