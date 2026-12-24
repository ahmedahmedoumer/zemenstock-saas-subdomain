import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import { iso } from '../common/money.js';
import { optionalText, requiredText } from '../common/text.js';
import { Person } from '../people/entities/person.entity.js';
import { CatalogService } from './catalog.service.js';
import type { AddressDto, LoginDto, ProfileDto, RegisterDto, WishlistDto } from './dto.js';
import { StoreAccount, StoreAddress, StoreSession, StoreWishlist } from './entities.js';
import { hashPassword, verifyPassword } from './password.js';

const sessionDays = 30;
const phoneMailHost = '@phone.adewire.local';

export function shopperEmail(email: string | null | undefined) {
  if (!email || email.endsWith(phoneMailHost)) return null;
  return email;
}

@Injectable()
export class AccountService {
  constructor(
    private readonly catalog: CatalogService,
    @InjectRepository(Person)
    private readonly people: Repository<Person>,
    @InjectRepository(StoreAccount)
    private readonly accounts: Repository<StoreAccount>,
    @InjectRepository(StoreSession)
    private readonly sessions: Repository<StoreSession>,
    @InjectRepository(StoreAddress)
    private readonly addresses: Repository<StoreAddress>,
    @InjectRepository(StoreWishlist)
    private readonly wishlist: Repository<StoreWishlist>,
  ) {}

  async register(body: RegisterDto) {
    const email = body.email.trim().toLowerCase();
    const taken = await this.accounts.findOne({ where: { email } });
    if (taken) throw new ConflictException('An account with this email already exists');
    const name = requiredText(body.name, 'Name');
    const phone = optionalText(body.phone);
    let person = await this.findCustomer(email);
    if (!person) {
      person = await this.people.save({
        id: randomUUID(),
        role: 'customer',
        name,
        phone,
        email,
        warehouseId: null,
        warehouseIds: [],
        allWarehouses: false,
        owner: false,
        permissionGroupId: null,
      });
    }
    const linked = await this.accounts.findOne({ where: { personId: person.id } });
    if (linked) throw new ConflictException('An account with this email already exists');
    const account = await this.accounts.save({
      id: randomUUID(),
      personId: person.id,
      email,
      passwordHash: hashPassword(body.password),
      createdAt: new Date(),
    });
    return this.openSession(account);
  }

  async registerShopper(input: { name?: string; phone?: string; email?: string; password?: string }) {
    const name = requiredText(input.name, 'Name');
    const phone = requiredText(input.phone, 'Phone');
    const password = input.password ?? '';
    if (password.length < 6 || password.length > 72) {
      throw new BadRequestException('Password must be at least 6 characters');
    }
    const email = input.email?.trim().toLowerCase() ?? '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.endsWith(phoneMailHost)) {
      throw new BadRequestException('A valid email is required');
    }
    const existingPhone = await this.accountByPhone(phone);
    if (existingPhone) throw new ConflictException('An account with this phone already exists');
    return this.register({ name, email, phone, password });
  }

  async loginShopper(login: string | undefined, password: string | undefined) {
    const key = login?.trim() ?? '';
    if (!key || !password) throw new UnauthorizedException('Those sign-in details are incorrect');
    const account = key.includes('@')
      ? await this.accounts.findOne({ where: { email: key.toLowerCase() } })
      : await this.accountByPhone(key);
    if (!account || !verifyPassword(password, account.passwordHash)) {
      throw new UnauthorizedException('Those sign-in details are incorrect');
    }
    return this.openSession(account);
  }

  async updateShopper(
    account: StoreAccount,
    input: { name?: string; email?: string; password?: string },
  ) {
    if (input.password) {
      if (input.password.length < 6 || input.password.length > 72) {
        throw new BadRequestException('Password must be at least 6 characters');
      }
      account.passwordHash = hashPassword(input.password);
      await this.accounts.save(account);
    }
    return this.update(account, { name: input.name, email: input.email });
  }

  async login(body: LoginDto) {
    const email = body.email.trim().toLowerCase();
    const account = await this.accounts.findOne({ where: { email } });
    if (!account || !verifyPassword(body.password, account.passwordHash)) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    return this.openSession(account);
  }

  async logout(token: string | null) {
    if (token) await this.sessions.delete({ id: token });
    return { signedOut: true };
  }

  async me(account: StoreAccount) {
    return this.present(account);
  }

  async update(account: StoreAccount, body: ProfileDto) {
    const person = await this.requirePerson(account.personId);
    if (body.name !== undefined) person.name = requiredText(body.name, 'Name');
    if (body.phone !== undefined) person.phone = optionalText(body.phone);
    if (body.email !== undefined) {
      const email = body.email.trim().toLowerCase();
      const taken = await this.accounts.findOne({ where: { email } });
      if (taken && taken.id !== account.id) throw new ConflictException('An account with this email already exists');
      account.email = email;
      person.email = email;
      await this.accounts.save(account);
    }
    await this.people.save(person);
    return this.present(account);
  }

  async listAddresses(account: StoreAccount) {
    const rows = await this.addresses.find({ where: { personId: account.personId }, order: { createdAt: 'ASC' } });
    return rows.map(presentAddress);
  }

  async addAddress(account: StoreAccount, body: AddressDto) {
    const parsed = parseAddress(body);
    if (parsed.isDefault) await this.addresses.update({ personId: account.personId }, { isDefault: false });
    const existing = await this.addresses.count({ where: { personId: account.personId } });
    const saved = await this.addresses.save({
      id: randomUUID(),
      personId: account.personId,
      ...parsed,
      isDefault: parsed.isDefault || existing === 0,
      createdAt: new Date(),
    });
    return presentAddress(saved);
  }

  async updateAddress(account: StoreAccount, id: string, body: AddressDto) {
    const current = await this.addresses.findOne({ where: { id, personId: account.personId } });
    if (!current) throw new NotFoundException('Address not found');
    const parsed = parseAddress(body);
    if (parsed.isDefault) await this.addresses.update({ personId: account.personId }, { isDefault: false });
    Object.assign(current, parsed);
    await this.addresses.save(current);
    return presentAddress(current);
  }

  async removeAddress(account: StoreAccount, id: string) {
    const current = await this.addresses.findOne({ where: { id, personId: account.personId } });
    if (!current) throw new NotFoundException('Address not found');
    await this.addresses.delete({ id });
    if (current.isDefault) {
      const next = await this.addresses.findOne({ where: { personId: account.personId }, order: { createdAt: 'ASC' } });
      if (next) {
        next.isDefault = true;
        await this.addresses.save(next);
      }
    }
    return { deleted: true };
  }

  async listWishlist(account: StoreAccount) {
    const rows = await this.wishlist.find({ where: { personId: account.personId }, order: { createdAt: 'DESC' } });
    const snapshot = await this.catalog.openCatalog();
    return rows
      .map((row) => snapshot.rows.find((item) => item.item.id === row.productId && item.published)?.item ?? null)
      .filter((item) => item !== null);
  }

  async addWishlist(account: StoreAccount, body: WishlistDto) {
    const snapshot = await this.catalog.openCatalog();
    const row = snapshot.rows.find(
      (item) => item.published && (item.item.id === body.productId || item.item.slug === body.productId),
    );
    if (!row) throw new NotFoundException('Product not found');
    const existing = await this.wishlist.findOne({ where: { personId: account.personId, productId: row.item.id } });
    if (!existing) {
      await this.wishlist.save({
        id: randomUUID(),
        personId: account.personId,
        productId: row.item.id,
        createdAt: new Date(),
      });
    }
    return this.listWishlist(account);
  }

  async removeWishlist(account: StoreAccount, productId: string) {
    const snapshot = await this.catalog.openCatalog();
    const row = snapshot.rows.find((item) => item.item.id === productId || item.item.slug === productId);
    await this.wishlist.delete({ personId: account.personId, productId: row?.item.id ?? productId });
    return this.listWishlist(account);
  }

  private async openSession(account: StoreAccount) {
    const token = randomUUID();
    const expiresAt = new Date(Date.now() + sessionDays * 24 * 60 * 60 * 1000);
    await this.sessions.save({ id: token, accountId: account.id, expiresAt, createdAt: new Date() });
    return { token, expiresAt: iso(expiresAt), customer: await this.present(account) };
  }

  private async present(account: StoreAccount) {
    const person = await this.requirePerson(account.personId);
    return {
      id: person.id,
      name: person.name,
      email: account.email,
      phone: person.phone,
      createdAt: iso(account.createdAt),
    };
  }

  private async requirePerson(id: string) {
    const person = await this.people.findOne({ where: { id } });
    if (!person) throw new NotFoundException('Customer not found');
    return person;
  }

  private async findCustomer(email: string) {
    const people = await this.people.find({ where: { role: 'customer' } });
    return people.find((person) => person.email?.toLowerCase() === email) ?? null;
  }

  private async accountByPhone(phone: string) {
    const needle = phone.replace(/\s+/g, '');
    const people = await this.people.find({ where: { role: 'customer' } });
    const person = people.find((item) => item.phone?.replace(/\s+/g, '') === needle);
    if (person) {
      const linked = await this.accounts.findOne({ where: { personId: person.id } });
      if (linked) return linked;
    }
    return this.accounts.findOne({ where: { email: phoneMail(phone) } });
  }
}

function phoneMail(phone: string) {
  const digits = phone.replace(/\D/g, '') || 'customer';
  return `${digits}${phoneMailHost}`;
}

function parseAddress(body: AddressDto) {
  return {
    label: optionalText(body.label),
    fullName: requiredText(body.fullName, 'Full name'),
    phone: requiredText(body.phone, 'Phone'),
    line1: requiredText(body.line1, 'Address'),
    line2: optionalText(body.line2),
    city: requiredText(body.city, 'City'),
    region: optionalText(body.region),
    country: requiredText(body.country, 'Country'),
    postalCode: optionalText(body.postalCode),
    isDefault: Boolean(body.isDefault),
  };
}

function presentAddress(address: StoreAddress) {
  return {
    id: address.id,
    label: address.label,
    fullName: address.fullName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2,
    city: address.city,
    region: address.region,
    country: address.country,
    postalCode: address.postalCode,
    isDefault: address.isDefault,
  };
}
