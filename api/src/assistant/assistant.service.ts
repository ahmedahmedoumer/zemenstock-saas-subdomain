import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { I18nService } from '../i18n/i18n.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { AskDto } from './ask.dto.js';

@Injectable()
export class AssistantService {
  constructor(
    private readonly settings: SettingsService,
    private readonly i18n: I18nService,
  ) {}

  /** Every question gets the same answer until a model stands behind this. The apps only know this address. */
  async ask(body: AskDto): Promise<{ reply: string }> {
    const settings = await this.settings.get();
    if (!settings.assistantEnabled) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'assistant_off',
        message: 'The AI assistant is turned off. Turn it on in Settings.',
      });
    }
    if (!body.question.trim()) throw new BadRequestException('Write a question');
    const { strings } = await this.i18n.catalog(body.locale || settings.language);
    return { reply: strings.assistantReply };
  }
}
