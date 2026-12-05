'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { forwardRef, useState, type InputHTMLAttributes } from 'react';

import { cn } from '@/lib/utils/cn';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  /** هوامش الحقل توضع هنا لا في className، وإلا امتد الزر فوق الهامش */
  wrapperClassName?: string;
};

/**
 * حقل كلمة مرور بزر إظهار/إخفاء.
 *
 * - الزر عند نهاية الحقل حسب اتجاه الحقل نفسه لا الصفحة (يمين حقل LTR حتى
 *   في صفحة عربية)، والحقل يحجز له المساحة كي لا يغطي النص.
 * - `aria-pressed` يعلن الحالة لقارئ الشاشة، والاسم يتبدّل معها.
 * - الحقل يبقى `dir="ltr"`: كلمات المرور لاتينية غالبًا، وعرضها من اليمين
 *   يقلب ترتيب الرموز المرئي عند الإظهار.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ className, wrapperClassName, dir = 'ltr', ...props }, ref) {
    const t = useTranslations('password');
    const [visible, setVisible] = useState(false);
    const Icon = visible ? EyeOff : Eye;
    const rtl = dir === 'rtl';

    return (
      <div className={cn('relative', wrapperClassName)}>
        <input
          ref={ref}
          {...props}
          type={visible ? 'text' : 'password'}
          dir={dir}
          // الإظهار لا يجوز أن يفعّل التصحيح التلقائي أو الاقتراحات
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className={cn(className, rtl ? 'pl-11' : 'pr-11', 'text-start')}
        />
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-pressed={visible}
          aria-label={visible ? t('hide') : t('show')}
          title={visible ? t('hide') : t('show')}
          disabled={props.disabled}
          className={cn(
            'absolute inset-y-0 grid w-11 place-items-center text-muted',
            rtl ? 'left-0' : 'right-0',
            'hover:text-foreground disabled:opacity-60',
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </button>
      </div>
    );
  },
);
