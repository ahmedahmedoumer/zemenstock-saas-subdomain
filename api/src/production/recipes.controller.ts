import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { RequiresModule } from '../entitlements/entitlement.decorators.js';
import { SaveRecipeDto } from './dto/save-recipe.dto.js';
import { ProductionService } from './production.service.js';
import { RequiresPermission } from '../access/access.decorators.js';

@RequiresModule('production')
@RequiresPermission('production')
@Controller('recipes')
export class RecipesController {
  constructor(private readonly production: ProductionService) {}

  @Get()
  findAll() {
    return this.production.findRecipes();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.production.findRecipe(id);
  }

  @Post()
  create(@Body() body: SaveRecipeDto) {
    return this.production.createRecipe(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: SaveRecipeDto) {
    return this.production.updateRecipe(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.production.removeRecipe(id);
  }
}
