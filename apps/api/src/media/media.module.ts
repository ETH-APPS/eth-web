import { Module } from '@nestjs/common';
import { SpacesStorage } from './spaces-storage.js';

@Module({ providers: [SpacesStorage], exports: [SpacesStorage] })
export class MediaModule {}
