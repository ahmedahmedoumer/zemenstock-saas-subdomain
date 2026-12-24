import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CreatePersonDto } from './dto/create-person.dto.js';
import { PayDueDto } from './dto/pay-due.dto.js';
import { PeopleQueryDto } from './dto/people-query.dto.js';
import { UpdatePersonDto } from './dto/update-person.dto.js';
import { PeopleService } from './people.service.js';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';

@RequiresModule('people', { readable: true })
@Controller('people')
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  findAll(@Query() query: PeopleQueryDto) {
    return this.people.findAll(query.role);
  }

  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  importFile(@UploadedFile() file?: { buffer?: Buffer; originalname?: string }, @Query('role') role?: string) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a CSV, Excel, or PDF file');
    return this.people.importFile(file.buffer, file.originalname ?? '', role ?? '');
  }

  @Post()
  create(@Body() body: CreatePersonDto) {
    return this.people.create(body);
  }

  @Post(':id/pay-due')
  payDue(@Param('id') id: string, @Body() body: PayDueDto) {
    return this.people.payDue(id, body);
  }

  @Post(':id/pay-return-due')
  payReturnDue(@Param('id') id: string, @Body() body: PayDueDto) {
    return this.people.payReturnDue(id, body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdatePersonDto) {
    return this.people.update(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.people.remove(id);
  }
}
