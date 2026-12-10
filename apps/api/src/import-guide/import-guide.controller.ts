import { Body, Controller, Get, Header, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CmsAccess } from '../articles/cms-access.decorator.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import { ApiErrorResponseDto } from '../openapi/api-error-response.dto.js';
import {
  CmsGuideDto,
  GuideAuthorOptionDto,
  PublishedGuideDto,
  SaveGuideDto,
} from './import-guide.dto.js';
import { ImportGuideService } from './import-guide.service.js';

@ApiTags('Import guide')
@Controller()
export class ImportGuideController {
  constructor(private readonly guide: ImportGuideService) {}

  @Get('pages/import-china-guide')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(200, PublishedGuideDto)
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  getPublished() {
    return this.guide.getPublished();
  }

  @Get('cms/pages/import-china-guide')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(200, CmsGuideDto)
  getCms() {
    return this.guide.getCms();
  }

  @Get('cms/pages/import-china-guide/authors')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(200, GuideAuthorOptionDto, true)
  listAuthors() {
    return this.guide.listAuthors();
  }

  @Put('cms/pages/import-china-guide')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(200, CmsGuideDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description: 'GUIDE_VERSION_CONFLICT',
  })
  save(@Body() input: SaveGuideDto) {
    return this.guide.save(input);
  }
}
