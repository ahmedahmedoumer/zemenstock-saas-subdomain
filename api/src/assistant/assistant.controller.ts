import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { AnyMember } from '../access/access.decorators.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { AskDto } from './ask.dto.js';
import { AssistantService } from './assistant.service.js';

@AnyMember()
@RequiresModule('ai')
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('ask')
  @HttpCode(200)
  ask(@Body() body: AskDto) {
    return this.assistant.ask(body);
  }
}
