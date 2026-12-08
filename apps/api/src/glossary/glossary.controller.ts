import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CmsAccess } from '../articles/cms-access.decorator.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import { ApiErrorResponseDto } from '../openapi/api-error-response.dto.js';
import {
  GlossaryQueryDto,
  PublicGlossaryQueryDto,
} from './dto/glossary-query.dto.js';
import {
  GlossaryEntryResponseDto,
  GlossaryListResponseDto,
} from './dto/glossary-response.dto.js';
import {
  CreateGlossaryEntryDto,
  UpdateGlossaryEntryDto,
} from './dto/save-glossary-entry.dto.js';
import { GlossaryService } from './glossary.service.js';

@ApiTags('Glossary')
@Controller()
export class GlossaryController {
  constructor(private readonly glossary: GlossaryService) {}

  @Get('glossary')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List all glossary keywords with no target or a published target',
    description:
      'Complete flat array, ordered by normalizedKeyword ASC then id ASC. No pagination, query parameters, or authentication. Empty results are []. Consumers group and filter by letter; # follows Z in the UI.',
  })
  @ApiDataResponse(200, GlossaryEntryResponseDto, true)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  listPublished(@Query() _query: PublicGlossaryQueryDto) {
    return this.glossary.listPublished();
  }

  @Get('cms/glossary')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List shared glossary entries across all authors',
    description:
      'Ordered by normalizedKeyword ASC then id ASC; items and pagination share one database snapshot.',
  })
  @ApiDataResponse(200, GlossaryListResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  listCms(@Query() query: GlossaryQueryDto) {
    return this.glossary.listCms(query);
  }

  @Post('cms/glossary')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Create a keyword with an optional published article target',
  })
  @ApiDataResponse(201, GlossaryEntryResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description: 'GLOSSARY_KEYWORD_CONFLICT',
  })
  create(@Body() input: CreateGlossaryEntryDto) {
    return this.glossary.save({
      keyword: input.keyword,
      articleId: input.articleId ?? null,
    });
  }

  @Put('cms/glossary/:id')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Replace a glossary keyword and article target',
    description:
      'Both keyword and articleId are required. Send null to detach the target. Does not change the article or its content timestamp.',
  })
  @ApiDataResponse(200, GlossaryEntryResponseDto)
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  @ApiConflictResponse({
    type: ApiErrorResponseDto,
    description: 'GLOSSARY_KEYWORD_CONFLICT',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateGlossaryEntryDto,
  ) {
    return this.glossary.save(input, id);
  }

  @Delete('cms/glossary/:id')
  @CmsAccess()
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a glossary entry without deleting its article',
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiNotFoundResponse({ type: ApiErrorResponseDto })
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.glossary.delete(id);
  }
}
