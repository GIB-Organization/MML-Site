import { DestroyRef, inject, Injectable } from '@angular/core';
import { PaymentApiService } from '../../services/api/paymentApi/payment-api.service';
import { PaymentStore } from './payment-store.store';
import { take } from 'rxjs';
import { ICreateCheckoutDTO } from '../../models/checkout.interface';
import { Router } from '@angular/router';
import { ERoutes } from '../../core/enums';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { ToasterService } from '../../services/toaster/toaster.service';

/** The server refuses a checkout whose total differs from its own quotation total (Pricing:RejectClientMismatch). */
export const PRICE_MISMATCH_CODE = 'PRICE_MISMATCH';

export function isPriceMismatch(err: unknown): boolean {
  const e = err as HttpErrorResponse | undefined;
  const body = e?.error;
  const code = body?.code ?? body?.Code ?? body?.extensions?.code;
  return e?.status === 409 && code === PRICE_MISMATCH_CODE;
}

@Injectable({
  providedIn: 'root',
})
export class PaymentStoreService {
  private api = inject(PaymentApiService);
  private store = inject(PaymentStore);
  private router = inject(Router);
  private toaster = inject(ToasterService);

  createCheckout(data:ICreateCheckoutDTO, ref:DestroyRef, quoteToken?: string){
    this.store.setLoading(true)
    return this.api.createPaymentCheckout(data, quoteToken).pipe(takeUntilDestroyed(ref)).subscribe({
        next:(res)=>{
            this.store.update({
              checkoutId:res.checkoutId
            })
            this.router.navigate([ERoutes.checkout])
        },
        complete:()=>{this.store.setLoading(false)},
        error:(err)=> {
          this.store.setLoading(false)
          // the quotation is stale: say so; the page's back link returns to the offers so the quote can be requested again
          if (isPriceMismatch(err)) this.toaster.addError('httpErrors.priceMismatch');
        }
    })
  }
  getPaymentStatus(checkoutId:string, resourcePath:string){
    this.store.setLoading(true)
    return this.api.getPaymentStatus(checkoutId, resourcePath).pipe(take(1)).subscribe({
        next:(res)=>{
            this.store.update({
              checkoutStatus:res.result
            })
        },
        complete:()=>{this.store.setLoading(false)},
        error:(err)=>{
          this.store.setLoading(false)
        }
    })
  }
}
