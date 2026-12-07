'use strict';

// 기부금영수증 설정 카드: 영수증에 찍을 교회 정보, 영수증 대상 헌금 종류.

(function (R) {
  const { el, availability } = R.dom;
  const { feedback } = R;

  const api = R.api.receipts;

  async function orgCard({ refresh }) {
    const org = await api.settings();
    const form = R.form.create({
      fields: [
        { name: 'number', label: '고유번호(사업자등록번호)', placeholder: '000-00-00000' },
        { name: 'address', label: '소재지', wide: true },
        { name: 'law', label: '근거법령', wide: true, hint: `교회는 보통 ${org.defaultLaw}(코드 405)입니다.` },
        { name: 'receiver', label: '수령인 표기', wide: true, hint: '영수증 맨 아래 "기부금 수령인" 옆에 찍힙니다. 예: ○○교회 담임목사 홍길동' },
      ],
      onDirtyChange: () => refreshButton(),
    });
    form.set(org);
    const saveButton = el('button.btn.btn-primary', { type: 'button', text: '저장' });
    function refreshButton() {
      availability(saveButton, form.isDirty(), '바뀐 내용이 없습니다.');
    }
    saveButton.addEventListener('click', async () => {
      try {
        await api.saveSettings(form.values());
        feedback.toast('저장했습니다.');
        await refresh();
      } catch (error) {
        feedback.failure(error);
      }
    });
    refreshButton();
    return el('div.card', {}, [
      el('div.card-title', { text: '영수증 단체 정보' }),
      el('div.card-desc', { text: `기부금 영수증의 '기부금 단체' 칸에 찍힙니다. 단체명은 교회 이름(${org.name || '미입력'})을 씁니다.` }),
      form.el,
      el('div.button-row.top-gap', {}, saveButton),
    ]);
  }

  async function categoriesCard({ refresh }) {
    const items = await api.categories();
    return el('div.card', {}, [
      el('div.card-title', { text: '영수증 대상 헌금 종류' }),
      el('div.card-desc', { text: '체크한 헌금만 영수증 합계에 들어갑니다. 이자 수입처럼 기부금이 아닌 수입은 빼세요.' }),
      el(
        'div.rows',
        {},
        items.length
          ? items.map((item) =>
              el(`label.row-line${item.active ? '' : '.is-off'}`, {}, [
                el('input', {
                  type: 'checkbox',
                  checked: item.included,
                  onchange: async (event) => {
                    try {
                      await api.setIncluded({ categoryId: item.id, included: event.target.checked });
                      feedback.toast(event.target.checked ? '영수증에 넣습니다.' : '영수증에서 뺍니다.');
                      await refresh();
                    } catch (error) {
                      feedback.failure(error);
                    }
                  },
                }),
                el('div.grow', { text: item.name }),
                item.active ? null : el('span.badge', { text: '사용 중지' }),
              ])
            )
          : el('div.row-line', {}, el('div.field-hint', { text: '수입 항목이 없습니다.' }))
      ),
    ]);
  }

  R.settingsCards = Object.assign(R.settingsCards || {}, { receipts: [orgCard, categoriesCard] });
})((window.Skywarden = window.Skywarden || {}));
