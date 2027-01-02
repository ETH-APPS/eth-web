import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CmsAccess } from '../articles/cms-access.decorator.js';
import { ApiDataResponse } from '../openapi/api-data-response.decorator.js';
import {
  ApiErrorResponse,
  validationExample,
} from '../openapi/api-error-response.decorator.js';
import {
  CmsDashboardArticleListDto,
  CmsDashboardChangeListDto,
  CmsDashboardPageQueryDto,
  CmsDashboardQueryDto,
  CmsDashboardResponseDto,
} from './cms-dashboard.dto.js';
import { CmsDashboardService } from './cms-dashboard.service.js';

@Controller('cms/dashboard')
@CmsAccess()
@ApiTags('CMS dashboard')
export class CmsDashboardController {
  constructor(private readonly dashboard: CmsDashboardService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Dashboard totals and bounded previews across all authors; no period trends or permanent activity history.',
  })
  @ApiDataResponse(200, CmsDashboardResponseDto)
  @ApiErrorResponse(400, {
    cases: {
      invalidQuery: validationExample({ recentArticlesLimit: ['MIN_VALUE'] }),
    },
  })
  get(@Query() query: CmsDashboardQueryDto) {
    return this.dashboard.get(query);
  }

  @Get('articles')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'All authors: one card per article or new draft; revision copies are indicated on their parent article.',
  })
  @ApiDataResponse(200, CmsDashboardArticleListDto)
  @ApiErrorResponse(400, {
    cases: { invalidQuery: validationExample({ page: ['MIN_VALUE'] }) },
  })
  articles(@Query() query: CmsDashboardPageQueryDto) {
    return this.dashboard.articles(query);
  }

  @Get('changes')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Paginated latest changes from existing resource timestamps; not an audit log.',
  })
  @ApiDataResponse(200, CmsDashboardChangeListDto)
  @ApiErrorResponse(400, {
    cases: { invalidQuery: validationExample({ page: ['MIN_VALUE'] }) },
  })
  changes(@Query() query: CmsDashboardPageQueryDto) {
    return this.dashboard.changes(query);
  }
}
