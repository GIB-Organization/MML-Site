import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';

import { OrderSummaryComponent } from './order-summary.component';
import { AuthStore } from '../../../store/authStore/auth-store.store';
import { BASE_URL_TOKEN } from '../../../core/injection-tokens/base-url.token';

describe('OrderSummaryComponent', () => {
  let authStore: AuthStore;

  const VALID_IBAN = 'SA0380000000608010167519';

  function create(profile?: Record<string, string>): { component: OrderSummaryComponent; fixture: ComponentFixture<OrderSummaryComponent> } {
    if (profile) authStore.update({ authData: { userId: '1', username: 'u', ...profile } });
    const fixture = TestBed.createComponent(OrderSummaryComponent);
    fixture.detectChanges();
    return { component: fixture.componentInstance, fixture };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OrderSummaryComponent, TranslateModule.forRoot()],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService,
        { provide: BASE_URL_TOKEN, useValue: 'http://localhost' },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).setDefaultLang('en');
    authStore = TestBed.inject(AuthStore);
    authStore.reset();
  });

  afterEach(() => authStore.reset());

  it('should create', () => {
    expect(create().component).toBeTruthy();
  });

  it('uses the profile that is already available', () => {
    const { component } = create({ bankName: 'Bank A', iban: VALID_IBAN, phoneNumber: '0791234567', email: 'a@b.com' });
    expect(component.bankName.value).toBe('Bank A');
    expect(component.iban.value).toBe(VALID_IBAN);
    expect(component.email.value).toBe('a@b.com');
  });

  it('fills the empty form when the profile arrives later and revalidates', () => {
    const { component } = create({});
    expect(component.bankName.value).toBe('');
    expect(component.form.valid).toBeFalse();
    authStore.update({ authData: { userId: '1', username: 'u', bankName: 'Bank A', iban: VALID_IBAN, phoneNumber: '0791234567', email: 'a@b.com' } });
    expect(component.bankName.value).toBe('Bank A');
    expect(component.iban.value).toBe(VALID_IBAN);
    expect(component.iban.errors).toBeNull();
    expect(component.bankName.errors).toBeNull();
  });

  it('never overwrites a field the customer has edited', () => {
    const { component } = create({});
    component.bankName.setValue('Typed Bank');
    component.bankName.markAsDirty();
    authStore.update({ authData: { userId: '1', username: 'u', bankName: 'Bank A', iban: VALID_IBAN } });
    expect(component.bankName.value).toBe('Typed Bank');
    expect(component.iban.value).toBe(VALID_IBAN);
  });

  it('stops following the store once destroyed', () => {
    const { component, fixture } = create({});
    fixture.destroy();
    authStore.update({ authData: { userId: '1', username: 'u', bankName: 'Late' } });
    expect(component.bankName.value).toBe('');
  });
});
