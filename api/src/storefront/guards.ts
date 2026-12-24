import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Request } from 'express';
import { Repository } from 'typeorm';
import { StoreAccount, StoreSession } from './entities.js';
import { tokensMatch } from '../tenancy/internal-token.js';

export type StoreRequest = Request & { storeAccount?: StoreAccount };

@Injectable()
export class StoreAuthService {
  constructor(
    @InjectRepository(StoreSession)
    private readonly sessions: Repository<StoreSession>,
    @InjectRepository(StoreAccount)
    private readonly accounts: Repository<StoreAccount>,
  ) {}

  async accountFrom(request: Request) {
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !header.toLowerCase().startsWith('bearer ')) return null;
    const token = header.slice(7).trim();
    if (!token) return null;
    const session = await this.sessions.findOne({ where: { id: token } });
    if (!session) return null;
    if (session.expiresAt.getTime() <= Date.now()) {
      await this.sessions.delete({ id: session.id });
      return null;
    }
    return this.accounts.findOne({ where: { id: session.accountId } });
  }
}

@Injectable()
export class StoreCustomerGuard implements CanActivate {
  constructor(private readonly auth: StoreAuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<StoreRequest>();
    const account = await this.auth.accountFrom(request);
    if (!account) throw new UnauthorizedException('Sign in required');
    request.storeAccount = account;
    return true;
  }
}

@Injectable()
export class OptionalCustomerGuard implements CanActivate {
  constructor(private readonly auth: StoreAuthService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<StoreRequest>();
    const header = request.headers.authorization;
    if (typeof header !== 'string' || !header.trim()) return true;
    const account = await this.auth.accountFrom(request);
    if (!account) throw new UnauthorizedException('Sign in required');
    request.storeAccount = account;
    return true;
  }
}

@Injectable()
export class StoreAdminGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const expected = this.config.get<string>('STOREFRONT_ADMIN_KEY')?.trim();
    if (!expected) {
      if (process.env.NODE_ENV === 'production') {
        throw new UnauthorizedException('Store admin key is required');
      }
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers['x-store-key'];
    const key = Array.isArray(header) ? header[0] : header;
    if (!tokensMatch(key ?? '', expected)) throw new UnauthorizedException('Store admin key is required');
    return true;
  }
}
