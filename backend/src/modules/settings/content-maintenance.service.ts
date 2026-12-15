import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export const CONTENT_ID_TABLES: Record<string, string> = {
  careers: 'careers',
  authors: 'authors',
  events: 'events',
  hero: 'hero_slides',
  news: 'news_articles',
  pages: 'pages',
  partners: 'partners',
  products: 'products',
  services: 'services',
  solutions: 'solutions',
  testimonials: 'testimonials',
};

export type ContentMaintenanceTask = 'repair-parent-ids' | 'compact-ids';
export type ContentMaintenanceMode = 'preview' | 'apply';
export type ContentMaintenanceJobState = 'running' | 'completed' | 'failed';

export interface ContentMaintenanceJob {
  id: string;
  task: ContentMaintenanceTask;
  mode: ContentMaintenanceMode;
  modules: string[];
  state: ContentMaintenanceJobState;
  output: string;
  startedAt: string;
  completedAt?: string;
  exitCode?: number | null;
}

export interface StartContentMaintenanceRequest {
  task: ContentMaintenanceTask;
  mode: ContentMaintenanceMode;
  modules: string[];
  previewJobId?: string;
  confirmedDatabaseBackup?: boolean;
  acknowledgedExternalIds?: boolean;
  confirmationText?: string;
}

const MAX_OUTPUT_CHARS = 250_000;
const JOB_TTL_MS = 2 * 60 * 60 * 1000;
const REQUIRED_COMPACTION_CONFIRMATION = 'RENUMEROTER LES IDS';

@Injectable()
export class ContentMaintenanceService {
  private readonly jobs = new Map<string, ContentMaintenanceJob>();
  private activeJobId: string | null = null;
  private readonly children = new Map<string, ChildProcess>();

  start(request: StartContentMaintenanceRequest): ContentMaintenanceJob {
    if (!request || typeof request !== 'object') throw new BadRequestException('Requête de maintenance invalide.');
    this.cleanupOldJobs();
    const modules = this.validateModules(request.modules);
    if (request.task !== 'repair-parent-ids' && request.task !== 'compact-ids') {
      throw new BadRequestException('Opération de maintenance inconnue.');
    }
    if (request.mode !== 'preview' && request.mode !== 'apply') {
      throw new BadRequestException('Mode de maintenance inconnu.');
    }
    if (this.activeJobId) {
      const active = this.jobs.get(this.activeJobId);
      if (active?.state === 'running') throw new ConflictException('Une opération de maintenance est déjà en cours.');
    }

    if (request.mode === 'apply') {
      if (!request.confirmedDatabaseBackup) {
        throw new BadRequestException('Confirmez qu’une sauvegarde complète de la base est disponible.');
      }
      const preview = request.previewJobId ? this.jobs.get(request.previewJobId) : undefined;
      if (
        !preview || preview.state !== 'completed' || preview.mode !== 'preview' || preview.task !== request.task ||
        [...preview.modules].sort().join(',') !== [...modules].sort().join(',')
      ) {
        throw new BadRequestException('Un aperçu terminé pour les mêmes modules est requis avant application.');
      }
      if (request.task === 'compact-ids') {
        if (!request.acknowledgedExternalIds || request.confirmationText !== REQUIRED_COMPACTION_CONFIRMATION) {
          throw new BadRequestException(`Pour renuméroter, confirmez les références externes et saisissez « ${REQUIRED_COMPACTION_CONFIRMATION} » exactement.`);
        }
      }
    }

    const backendRoot = resolve(__dirname, '../../../');
    const scriptName = request.task === 'compact-ids' ? 'compact-content-ids.mjs' : 'repair-translation-parent-ids.mjs';
    const scriptPath = resolve(backendRoot, 'scripts', scriptName);
    if (!existsSync(scriptPath)) {
      throw new ConflictException(`Script de maintenance introuvable: ${scriptPath}`);
    }

    const args = [scriptPath, `--tables=${modules.map((module) => CONTENT_ID_TABLES[module]).join(',')}`];
    if (request.mode === 'apply') {
      args.push('--apply');
      if (request.task === 'compact-ids') args.push('--confirm-renumber', '--acknowledge-external-ids');
    }

    const job: ContentMaintenanceJob = {
      id: randomUUID(),
      task: request.task,
      mode: request.mode,
      modules,
      state: 'running',
      output: '',
      startedAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    this.activeJobId = job.id;

    const child = spawn(process.execPath, args, {
      cwd: backendRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.children.set(job.id, child);
    const timeout = setTimeout(() => {
      if (job.state !== 'running') return;
      job.output = `${job.output}\nDélai maximal de maintenance dépassé; arrêt demandé.`.slice(-MAX_OUTPUT_CHARS);
      child.kill('SIGTERM');
    }, 15 * 60 * 1000);
    timeout.unref();
    const append = (chunk: Buffer) => {
      job.output = `${job.output}${chunk.toString('utf8')}`.slice(-MAX_OUTPUT_CHARS);
    };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    child.once('error', (error) => {
      append(Buffer.from(`\nÉchec du lancement du script: ${error.message}`));
      job.state = 'failed';
      job.completedAt = new Date().toISOString();
      this.finish(job.id);
    });
    child.once('close', (code) => {
      clearTimeout(timeout);
      if (job.state === 'running') {
        job.state = code === 0 ? 'completed' : 'failed';
        job.exitCode = code;
        job.completedAt = new Date().toISOString();
      }
      this.finish(job.id);
    });
    return { ...job };
  }

  get(jobId: string): ContentMaintenanceJob {
    this.cleanupOldJobs();
    const job = this.jobs.get(jobId);
    if (!job) throw new NotFoundException('Opération de maintenance introuvable ou expirée.');
    return { ...job };
  }

  private validateModules(input: unknown): string[] {
    if (!Array.isArray(input) || input.length === 0 || input.length > Object.keys(CONTENT_ID_TABLES).length) {
      throw new BadRequestException('Sélectionnez au moins un module valide.');
    }
    const modules = [...new Set(input)];
    if (modules.some((module) => typeof module !== 'string' || !Object.prototype.hasOwnProperty.call(CONTENT_ID_TABLES, module))) {
      throw new BadRequestException('La sélection contient un module non autorisé.');
    }
    return modules as string[];
  }

  private finish(jobId: string): void {
    this.children.delete(jobId);
    if (this.activeJobId === jobId) this.activeJobId = null;
  }

  private cleanupOldJobs(): void {
    const cutoff = Date.now() - JOB_TTL_MS;
    for (const [id, job] of this.jobs) {
      if (job.state !== 'running' && Date.parse(job.completedAt || job.startedAt) < cutoff) this.jobs.delete(id);
    }
  }
}
