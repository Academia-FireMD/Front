import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { FileUploadModule } from 'primeng/fileupload';
import { InputSwitchModule } from 'primeng/inputswitch';
import { InputTextModule } from 'primeng/inputtext';
import { ToastrService } from 'ngx-toastr';
import {
  CAMPUS_DARK_GROUND,
  CAMPUS_DARK_SURFACE,
  HEX_COLOR,
  campusPalette,
  contrastRatio,
} from '../../shared/styles/campus-palette';
import { CampusTheme } from '../../shared/models/appearance.model';
import {
  AppConfig,
  CampusBrandColors,
} from '../../shared/models/app-config.model';
import { AppConfigService } from '../../services/app-config.service';
import { ModuloApp } from '../../shared/models/modulo-app.enum';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
/** Fallback servido desde `public/` (mounted at root por angular.json). */
const FALLBACK_LOGO = '/white_logo.png';

const DARK_FIELDS = [
  { key: 'darkPrimaryColor', label: 'Color primario' },
  { key: 'darkSecondaryColor', label: 'Color secundario' },
  { key: 'darkBackgroundColor', label: 'Fondo' },
  { key: 'darkSurfaceColor', label: 'Tarjetas y campos' },
] as const;

type DarkKey = (typeof DARK_FIELDS)[number]['key'];
type Branding = CampusBrandColors & Pick<AppConfig, 'appName'>;

interface ModuloRow {
  modulo: ModuloApp;
  label: string;
  enabled: boolean;
}

@Component({
  selector: 'app-config-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    ButtonModule,
    InputTextModule,
    FileUploadModule,
    InputSwitchModule,
    ConfirmDialogModule,
  ],
  providers: [ConfirmationService],
  templateUrl: './config-page.component.html',
  styleUrl: './config-page.component.scss',
})
export class ConfigPageComponent {
  readonly appConfigService = inject(AppConfigService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastrService);
  private readonly confirmation = inject(ConfirmationService);

  readonly fallbackLogo = FALLBACK_LOGO;
  readonly logoMimes = ALLOWED_LOGO_MIMES.join(',');
  readonly logoMaxBytes = MAX_LOGO_BYTES;

  readonly appearanceTabs: readonly CampusTheme[] = ['light', 'dark'];
  readonly appearanceTab = signal<CampusTheme>('light');
  readonly darkFields = DARK_FIELDS;
  private baseline = this.appConfigService.appConfig();

  readonly brandingForm = this.fb.nonNullable.group({
    appName: [
      '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(60)],
    ],
    primaryColor: ['', [Validators.required, Validators.pattern(HEX_COLOR)]],
    secondaryColor: ['', [Validators.required, Validators.pattern(HEX_COLOR)]],
    darkPrimaryColor: ['', Validators.pattern(HEX_COLOR)],
    darkSecondaryColor: ['', Validators.pattern(HEX_COLOR)],
    darkBackgroundColor: ['', Validators.pattern(HEX_COLOR)],
    darkSurfaceColor: ['', Validators.pattern(HEX_COLOR)],
  });
  private readonly formValues = toSignal(this.brandingForm.valueChanges, {
    initialValue: this.brandingForm.getRawValue(),
  });

  readonly preview = computed(() => {
    const values = this.formValues();
    const theme = this.appearanceTab();
    const palette = campusPalette(
      {
        ...values,
        primaryColor:
          validHex(values.primaryColor) ?? this.baseline.primaryColor,
        secondaryColor:
          validHex(values.secondaryColor) ?? this.baseline.secondaryColor,
      },
      theme,
    );
    return palette.css;
  });

  readonly contrast = computed(() => {
    const css = this.preview();
    const pairs = [
      ['Texto del fondo', '--campus-ground-text', '--surface-ground'],
      ['Texto de la tarjeta', '--campus-card-text', '--surface-card'],
      ['Botón primario', '--primary-color-text', '--primary-color'],
      ['Botón secundario', '--secondary-color-text', '--secondary-color'],
    ];
    return pairs.map(([label, foreground, background]) => ({
      label,
      value: contrastRatio(css[foreground], css[background]).toFixed(2),
    }));
  });

  readonly inherit = computed<Record<DarkKey, string>>(() => ({
    darkPrimaryColor:
      validHex(this.formValues().primaryColor) ?? this.baseline.primaryColor,
    darkSecondaryColor:
      validHex(this.formValues().secondaryColor) ??
      this.baseline.secondaryColor,
    darkBackgroundColor: CAMPUS_DARK_GROUND,
    darkSurfaceColor: CAMPUS_DARK_SURFACE,
  }));

  chooseTab(theme: CampusTheme, event?: KeyboardEvent): void {
    if (event) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
        return;
      event.preventDefault();
      theme =
        event.key === 'Home'
          ? 'light'
          : event.key === 'End'
            ? 'dark'
            : theme === 'light'
              ? 'dark'
              : 'light';
      document.getElementById(`paleta-tab-${theme}`)?.focus();
    }
    this.appearanceTab.set(theme);
  }

  /** Spinner state per botón. */
  readonly savingBranding = signal<boolean>(false);
  readonly uploadingLogo = signal<boolean>(false);
  readonly deletingLogo = signal<boolean>(false);
  readonly togglingModulo = signal<ModuloApp | null>(null);
  /** Preview transitorio antes de upload (FileReader). */
  readonly logoPreview = signal<string | null>(null);
  private pendingLogoFile: File | null = null;

  readonly modulos = computed<ModuloRow[]>(() => {
    const estado = this.appConfigService.estadoModulos();
    return Object.values(ModuloApp).map((m) => ({
      modulo: m,
      label: this.formatLabel(m),
      enabled: estado[m] === true,
    }));
  });

  /** Sincroniza el form con el signal cuando la config se recarga (post-409). */
  ngOnInit(): void {
    this.refillForm();
  }

  private refillForm(): void {
    this.baseline = this.appConfigService.appConfig();
    this.brandingForm.reset({
      appName: this.baseline.appName,
      primaryColor: this.baseline.primaryColor,
      secondaryColor: this.baseline.secondaryColor,
      darkPrimaryColor: this.baseline.darkPrimaryColor ?? '',
      darkSecondaryColor: this.baseline.darkSecondaryColor ?? '',
      darkBackgroundColor: this.baseline.darkBackgroundColor ?? '',
      darkSurfaceColor: this.baseline.darkSurfaceColor ?? '',
    });
  }

  private brandingChanges(): Partial<Branding> {
    const values = this.brandingForm.getRawValue();
    const branding: Branding = {
      ...values,
      darkPrimaryColor: validHex(values.darkPrimaryColor),
      darkSecondaryColor: validHex(values.darkSecondaryColor),
      darkBackgroundColor: validHex(values.darkBackgroundColor),
      darkSurfaceColor: validHex(values.darkSurfaceColor),
    };
    return Object.fromEntries(
      Object.entries(branding).filter(
        ([key, value]) =>
          value !== (this.baseline[key as keyof Branding] ?? null),
      ),
    );
  }

  private adoptLogoVersion(): void {
    const current = this.appConfigService.appConfig();
    const fields = [
      'appName',
      'primaryColor',
      'secondaryColor',
      ...DARK_FIELDS.map((field) => field.key),
    ] as const;
    if (
      fields.every(
        (field) => (this.baseline[field] ?? null) === (current[field] ?? null),
      )
    ) {
      this.baseline = current;
    }
  }

  async onSaveBranding(): Promise<void> {
    if (this.brandingForm.invalid) {
      this.brandingForm.markAllAsTouched();
      this.toast.error('Revisa los campos del formulario');
      return;
    }
    if (this.savingBranding() || this.uploadingLogo() || this.deletingLogo())
      return;

    const changes = this.brandingChanges();
    if (Object.keys(changes).length === 0) return;
    this.savingBranding.set(true);
    try {
      const result = await this.appConfigService.updateConfig(
        changes,
        this.baseline.updatedAt,
      );
      if (result.ok) {
        this.toast.success('Branding actualizado');
        this.refillForm();
      } else if (result.code === 'STALE_CONFIG') {
        this.toast.warning(
          result.message ??
            'Otro admin modificó la config mientras editabas. Recargando…',
        );
        this.refillForm();
      } else {
        this.toast.error(result.message ?? 'No se pudo guardar');
      }
    } finally {
      this.savingBranding.set(false);
    }
  }

  /**
   * Pre-validación client-side del logo + preview con FileReader. NO sube
   * hasta que el usuario click "Subir".
   */
  onLogoSelected(event: { files: File[] }): void {
    const file = event.files?.[0];
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      this.toast.error('Logo debe pesar menos de 2MB');
      this.pendingLogoFile = null;
      this.logoPreview.set(null);
      return;
    }
    if (!ALLOWED_LOGO_MIMES.includes(file.type)) {
      this.toast.error('Formato no soportado. Usa JPG, PNG o WEBP');
      this.pendingLogoFile = null;
      this.logoPreview.set(null);
      return;
    }
    this.pendingLogoFile = file;
    const reader = new FileReader();
    reader.onload = () => {
      this.logoPreview.set(reader.result as string);
    };
    reader.readAsDataURL(file);
  }

  async onUploadLogo(): Promise<void> {
    if (!this.pendingLogoFile) {
      this.toast.error('Selecciona un archivo primero');
      return;
    }
    if (this.savingBranding() || this.uploadingLogo() || this.deletingLogo())
      return;
    this.uploadingLogo.set(true);
    try {
      const url = await this.appConfigService.uploadLogo(this.pendingLogoFile);
      if (url) {
        this.adoptLogoVersion();
        this.toast.success('Logo subido');
        this.pendingLogoFile = null;
        this.logoPreview.set(null);
      } else {
        this.toast.error('Error subiendo logo, reintenta');
      }
    } finally {
      this.uploadingLogo.set(false);
    }
  }

  onDeleteLogo(): void {
    this.confirmation.confirm({
      message: '¿Eliminar el logo actual? Volverá al fallback.',
      header: 'Confirmar eliminación',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Sí, eliminar',
      rejectLabel: 'Cancelar',
      accept: () => this.doDeleteLogo(),
    });
  }

  private async doDeleteLogo(): Promise<void> {
    if (this.savingBranding() || this.uploadingLogo() || this.deletingLogo())
      return;
    this.deletingLogo.set(true);
    try {
      const ok = await this.appConfigService.deleteLogo();
      if (ok) {
        this.adoptLogoVersion();
        this.toast.success('Logo eliminado');
      } else {
        this.toast.error('Error eliminando logo');
      }
    } finally {
      this.deletingLogo.set(false);
    }
  }

  async onToggleModulo(modulo: ModuloApp, enabled: boolean): Promise<void> {
    this.togglingModulo.set(modulo);
    try {
      const ok = await this.appConfigService.toggleModulo(modulo, enabled);
      if (ok) {
        this.toast.success(
          `Módulo ${this.formatLabel(modulo)} ${enabled ? 'habilitado' : 'deshabilitado'}`,
        );
      } else {
        this.toast.error('No se pudo actualizar el módulo');
      }
    } finally {
      this.togglingModulo.set(null);
    }
  }

  onLogoError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.src.endsWith(FALLBACK_LOGO)) return;
    img.src = FALLBACK_LOGO;
  }

  private formatLabel(modulo: ModuloApp): string {
    if (modulo === ModuloApp.PSICOTECNICOS) return 'Psicotécnicos';
    const lower = modulo.toLowerCase().replace(/_/g, ' ');
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }
}

function validHex(value?: string): string | null {
  return value && HEX_COLOR.test(value) ? value : null;
}
