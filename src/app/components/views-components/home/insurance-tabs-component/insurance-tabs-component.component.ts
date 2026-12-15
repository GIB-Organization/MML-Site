import { NgClass } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { SettingsQuery } from '../../../../store/settings/settings.query';
import { SettingsApiService } from '../../../../services/api/settingsApi/settings-api.service';
import { toSafeExternalUrl } from '../../../../core/utils/safeUrl';
import { IGeneralSettings } from '../../../../models/settings.interface';

@Component({
  selector: 'app-insurance-tabs-component',
  standalone: true,
  imports: [TranslateModule, NgClass],
  templateUrl: './insurance-tabs-component.component.html',
  styleUrl: './insurance-tabs-component.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InsuranceTabsComponentComponent implements OnInit  {
  settingsQuery = inject(SettingsQuery);
  settingsApiService = inject(SettingsApiService);
  private cdr = inject(ChangeDetectorRef);
  generalSettings?:IGeneralSettings;

  tabs:{lang: string, active?:boolean, show: boolean, url?: string}[]=[
    {
      lang:'carInsurance',
      show: this.generalSettings?.showCarInsurance??false,
      url: this.generalSettings?.carInsuranceUrl,
    },
    {
      lang:'medicalInsurance', 
      show: this.generalSettings?.showMedicalInsurance??false,
      url: this.generalSettings?.medicalInsuranceUrl,
    },
    {
      lang:'medicalFaultsInsurance',
      show: this.generalSettings?.showMedicalFaults??false,
      url: this.generalSettings?.medicalFaultsUrl,
      active: true,
    },
  ]

  ngOnInit(): void {
      this.getGeneralSettings();
  }

  private updateTabs(): void {
    this.tabs=[
      {
        lang:'carInsurance',
        show: this.generalSettings?.showCarInsurance??false,
        url: this.generalSettings?.carInsuranceUrl,
      },
      {
        lang:'medicalInsurance',
        show: this.generalSettings?.showMedicalInsurance??false,
        url: this.generalSettings?.medicalInsuranceUrl,
      },
      {
        lang:'medicalFaultsInsurance',
        show: this.generalSettings?.showMedicalFaults??false,
        url: this.generalSettings?.medicalFaultsUrl,
        active: true,
      },
    ]
    }

  openTab(tab: {url?: string}): void {
    // VULN-065: the address comes from the server; navigate only to a vetted http(s)/mailto/tel address
    const safe = toSafeExternalUrl(tab.url);
    if (safe) {
      this.navigate(safe);
    }
  }

  /** Separate method so that a spec can observe the navigation. */
  protected navigate(url: string): void {
    window.location.href = url;
  }

  getGeneralSettings(){
    this.settingsApiService.getGeneralSettings().subscribe(res => {
      this.generalSettings = res.result;
      this.updateTabs();
      this.cdr.markForCheck();
    })
  }

  get visibleTabsCount(): number {
    return this.tabs.filter(tab => tab.show).length;
  }
  
}
