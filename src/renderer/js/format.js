'use strict';

// 보여 주는 모양만 다룬다. 값을 바꾸지 않는다.

(function (R) {
  const ACTION_LABEL = { create: '등록', update: '수정', delete: '삭제' };
  const DOMAIN_LABEL = {
    registry: '교적',
    finance: '재정',
    attendance: '출석',
    receipts: '기부금영수증',
    dashboard: '대시보드',
  };
  const KIND_LABEL = { income: '수입', expense: '지출' };

  /** 금액은 원 단위 정수. 소수를 쓰지 않으므로 오차가 생길 자리가 없다. */
  function won(value) {
    const number = Number(value) || 0;
    return `${number.toLocaleString('ko-KR')}원`;
  }

  function number(value) {
    return (Number(value) || 0).toLocaleString('ko-KR');
  }

  /** 'YYYY-MM-DD HH:mm:ss' → 'YYYY-MM-DD HH:mm' */
  function stamp(value) {
    return value ? String(value).slice(0, 16) : '—';
  }

  function today() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  function age(birthDate) {
    if (!birthDate || birthDate.length < 10) return '';
    const born = new Date(birthDate);
    if (Number.isNaN(born.getTime())) return '';
    const now = new Date();
    let years = now.getFullYear() - born.getFullYear();
    const beforeBirthday =
      now.getMonth() < born.getMonth() ||
      (now.getMonth() === born.getMonth() && now.getDate() < born.getDate());
    if (beforeBirthday) years -= 1;
    return years >= 0 && years < 130 ? `만 ${years}세` : '';
  }

  /** 여러 조각을 가운뎃점으로 잇되, 빈 조각은 버린다. */
  function join(parts, separator = ' · ') {
    return parts.filter((part) => part !== null && part !== undefined && part !== '').join(separator);
  }

  R.format = {
    won,
    number,
    stamp,
    today,
    age,
    join,
    actionLabel: (value) => ACTION_LABEL[value] || value,
    domainLabel: (value) => DOMAIN_LABEL[value] || value,
    domains: () => Object.keys(DOMAIN_LABEL),
    kindLabel: (value) => KIND_LABEL[value] || value,
  };
})((window.Skywarden = window.Skywarden || {}));
