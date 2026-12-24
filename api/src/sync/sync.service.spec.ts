import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { mergeEdit, same } from './merge.js';
import { conflictCode } from './sync.service.js';

describe('which failures are worth sending again', () => {
  it('asks a person when the server would give the same answer', () => {
    expect(conflictCode(new BadRequestException('Soap does not have enough stock in this warehouse'))).toBe('stock_conflict');
    expect(conflictCode(new BadRequestException('Choose a customer'))).toBe('rejected');
    expect(conflictCode(new ForbiddenException('Your role does not allow this.'))).toBe('not_allowed');
    expect(conflictCode(new NotFoundException('Sale not found'))).toBe('missing');
    expect(conflictCode(new ConflictException({ code: 'edit_conflict' }))).toBe('edit_conflict');
  });

  it('retries when the server or its database had trouble', () => {
    expect(conflictCode(new Error('Connection terminated'))).toBeNull();
    expect(conflictCode(new InternalServerErrorException())).toBeNull();
  });
});

describe('joining an offline edit with the record as it is now', () => {
  const base = { name: 'Soap', price: 20, note: null };

  it('keeps what each side changed', () => {
    expect(mergeEdit({ name: 'Soap bar', price: 20, note: null }, base, { name: 'Soap', price: '25', note: '' })).toMatchObject({
      name: 'Soap bar',
      price: '25',
    });
  });

  it('stops when both sides changed the same field differently', () => {
    expect(() => mergeEdit({ ...base, price: 22 }, base, { ...base, price: 25 })).toThrow(ConflictException);
    expect(mergeEdit({ ...base, price: 25 }, base, { ...base, price: '25.00' })).toMatchObject({ price: '25.00' });
  });

  it('reads form text and stored values as the same thing', () => {
    expect(same('20.00', 20)).toBe(true);
    expect(same('', null)).toBe(true);
    expect(same([{ productId: 'a', qty: 1 }], [{ qty: '1', productId: 'a' }])).toBe(true);
    expect(same('A1', 'A2')).toBe(false);
  });
});
