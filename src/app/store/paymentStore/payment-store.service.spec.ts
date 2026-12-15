import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { MessageService } from 'primeng/api';

import { isPriceMismatch, PaymentStoreService } from './payment-store.service';
import { PaymentStoreQuery } from './payment-store.query';
import { ToasterService } from '../../services/toaster/toaster.service';
import { BASE_URL_TOKEN } from '../../core/injection-tokens/base-url.token';
import { ICreateCheckoutDTO } from '../../models/checkout.interface';

describe('PaymentStoreService createCheckout', () => {
  let service: PaymentStoreService;
  let http: HttpTestingController;
  let toaster: ToasterService;
  let navigate: jasmine.Spy;
  const DATA = {} as ICreateCheckoutDTO;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), MessageService, { provide: BASE_URL_TOKEN, useValue: 'http://localhost' }],
    });
    service = TestBed.inject(PaymentStoreService);
    http = TestBed.inject(HttpTestingController);
    toaster = TestBed.inject(ToasterService);
    navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    spyOn(toaster, 'addError');
  });

  function run(status: number, body: object | null) {
    service.createCheckout(DATA, TestBed.inject(DestroyRef));
    const loading = TestBed.inject(PaymentStoreQuery);
    http.expectOne('http://localhost/payment/createCheckout').flush(body, { status, statusText: 'x' });
    return loading;
  }

  it('shows the price-changed message on 409 PRICE_MISMATCH, stops loading and does not navigate', () => {
    const q = run(409, { code: 'PRICE_MISMATCH' });
    expect(toaster.addError).toHaveBeenCalledOnceWith('httpErrors.priceMismatch');
    expect(navigate).not.toHaveBeenCalled();
    let loading: boolean | undefined;
    q.selectLoading().subscribe(v => loading = v).unsubscribe();
    expect(loading).toBeFalse();
  });

  it('does not show the price message for other errors', () => {
    run(409, { code: 'OTHER' });
    run(500, { code: 'PRICE_MISMATCH' });
    expect(toaster.addError).not.toHaveBeenCalled();
  });

  it('isPriceMismatch reads the code from the body', () => {
    expect(isPriceMismatch({ status: 409, error: { code: 'PRICE_MISMATCH' } })).toBeTrue();
    expect(isPriceMismatch({ status: 409, error: null })).toBeFalse();
  });
});
