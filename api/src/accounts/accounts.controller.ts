import { Body, CanActivate, Controller, Delete, type ExecutionContext, Get, Injectable, Param, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsString } from 'class-validator';
import type { Request } from 'express';
import { AnyMember } from '../access/access.decorators.js';
import { internalApiToken, tokensMatch } from '../tenancy/internal-token.js';
import { AccountsService } from './accounts.service.js';

export class CloseAccountDto {
  /** The addresses of the stocks that go with the account. */
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  stocks!: string[];
}

@Injectable()
class WebAppOnly implements CanActivate {
  canActivate(context: ExecutionContext) {
    const token = context.switchToHttp().getRequest<Request>().headers['x-internal-token'];
    if (tokensMatch(typeof token === 'string' ? token : '', internalApiToken())) return true;
    throw new UnauthorizedException('Your session is not authorized. Sign in again.');
  }
}

/** Only the web app reaches this, with the internal token, after it has checked the person's password. */
@UseGuards(WebAppOnly)
@AnyMember()
@Controller('internal/accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get(':userId')
  summary(@Param('userId') userId: string) {
    return this.accounts.summary(userId);
  }

  @Delete(':userId')
  close(@Param('userId') userId: string, @Body() body: CloseAccountDto) {
    return this.accounts.close(userId, body.stocks);
  }
}
