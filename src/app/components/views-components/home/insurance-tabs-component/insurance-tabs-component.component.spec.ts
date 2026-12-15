import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TranslateModule } from '@ngx-translate/core';

import { BASE_URL_TOKEN } from '../../../../core/injection-tokens/base-url.token';
import { InsuranceTabsComponentComponent } from './insurance-tabs-component.component';

class Probe extends InsuranceTabsComponentComponent {
  visited: string[] = [];
  protected override navigate(url: string): void { this.visited.push(url); }
}

describe('InsuranceTabsComponentComponent', () => {
  let component: Probe;
  let fixture: ComponentFixture<Probe>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Probe, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: BASE_URL_TOKEN, useValue: 'https://api.test/api/v1' }],
    }).compileComponents();

    fixture = TestBed.createComponent(Probe);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('VULN-065 navigates to a safe https address', () => {
    component.openTab({ url: 'https://partner.example/offer' });
    expect(component.visited).toEqual(['https://partner.example/offer']);
  });

  it('VULN-065 does nothing for javascript:, data: or empty addresses', () => {
    component.openTab({ url: 'javascript:alert(1)' });
    component.openTab({ url: 'data:text/html,<b>x</b>' });
    component.openTab({ url: 'vbscript:x' });
    component.openTab({ url: '' });
    component.openTab({});
    expect(component.visited).toEqual([]);
  });
});
