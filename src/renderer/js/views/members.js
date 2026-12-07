'use strict';

// 교적 화면. 목록에서 고르고, 오른쪽에서 보고 고친다.

(function (R) {
  const { el, availability } = R.dom;
  const { format, api, feedback } = R;

  const STATUS_BADGE = { 재적: 'accent', 이명: 'muted', 별세: 'muted' };

  function statusOptions(statuses) {
    return statuses.map((status) => ({ value: status, label: status }));
  }

  /** 심방 기록 한 건을 넣거나 고칠 때 되묻는 창 */
  async function visitDialog({ title, visited_on, content }) {
    const dateInput = el('input.input', { type: 'date', value: visited_on || format.today() });
    const contentInput = el('textarea.textarea', { rows: 5, value: content || '', placeholder: '나눈 이야기, 살펴야 할 일' });
    const error = el('div.field-hint');

    const result = await R.feedback.openModal({
      title,
      wide: true,
      body: el('div.field-grid.one', {}, [
        el('div.field', {}, [el('label.field-label', { text: '날짜' }), dateInput]),
        el('div.field', {}, [el('label.field-label', { text: '내용' }), contentInput, error]),
      ]),
      actions: [
        { label: '취소', value: null },
        {
          label: '저장',
          primary: true,
          resolve: () => {
            if (!dateInput.value) {
              error.textContent = '날짜를 입력하세요.';
              dateInput.focus();
              return undefined;
            }
            return { visited_on: dateInput.value, content: contentInput.value };
          },
        },
      ],
    });
    return result;
  }

  function mount(container, context) {
    let options = { districts: [], positions: [], statuses: ['재적', '이명', '별세'], households: [] };
    let currentDetail = null; // 서버에서 받아온 상세
    let draft = false; // 아직 등록하지 않은 새 성도

    const view = R.splitView.create({
      searchPlaceholder: '이름 · 연락처 · 구역 검색',
      createLabel: '+ 새로 등록',
      createTip: `새 성도 등록 (${context.modifierLabel}+N)`,
      emptyText: '해당하는 성도가 없습니다.',
      filters: [
        { name: 'district', label: '구역·부서', options: [{ value: '', label: '구역 전체' }] },
        { name: 'position', label: '직분', options: [{ value: '', label: '직분 전체' }] },
        { name: 'status', label: '상태', options: [{ value: '', label: '상태 전체' }] },
      ],
      renderRow: (row) => [
        el('div.row-main', {}, [
          el('div.row-title', { text: row.name }),
          el('div.row-meta', { text: format.join([row.position, row.district, row.household_name]) || '—' }),
        ]),
        row.status && row.status !== '재적' ? el('span.badge', { text: row.status }) : null,
      ],
      onChange: () => reload({ keepSelection: true }),
      onCreate: () => startDraft(),
      onSelect: (id) => openMember(id),
      isDirty: () => hasUnsaved(),
    });

    container.appendChild(view.el);

    function hasUnsaved() {
      return Boolean(currentDetail && currentDetail.controls && currentDetail.controls.isDirty());
    }

    // ── 목록 ────────────────────────────────────────────

    async function loadOptions() {
      options = await api.members.options();
      view.setFilterOptions('district', [
        { value: '', label: '구역 전체' },
        ...options.districts.map((value) => ({ value, label: value })),
      ]);
      view.setFilterOptions('position', [
        { value: '', label: '직분 전체' },
        ...options.positions.map((value) => ({ value, label: value })),
      ]);
      view.setFilterOptions('status', [
        { value: '', label: '상태 전체' },
        ...options.statuses.map((value) => ({ value, label: value })),
      ]);
    }

    async function reload(opts = {}) {
      const rows = await api.members.list({
        query: view.query(),
        district: view.filter('district'),
        position: view.filter('position'),
        status: view.filter('status'),
      });
      view.setRows(rows, { keepSelection: opts.keepSelection === true && !draft });
      if (!draft && view.selectedId === null) showEmpty();
    }

    function showEmpty() {
      currentDetail = null;
      view.showEmptyDetail('왼쪽에서 성도를 고르세요.', '아직 등록된 성도가 없다면 아래 등록 단추를 누르세요.');
    }

    // ── 상세 ────────────────────────────────────────────

    function buildSections(onDirty) {
      const basic = R.form.create({
        onDirtyChange: onDirty,
        fields: [
          { name: 'name', label: '이름', placeholder: '홍길동' },
          { name: 'birth_date', label: '생년월일', type: 'date' },
          {
            name: 'gender',
            label: '성별',
            type: 'select',
            options: [
              { value: '', label: '—' },
              { value: '남', label: '남' },
              { value: '여', label: '여' },
            ],
          },
          { name: 'phone', label: '연락처', placeholder: '010-0000-0000' },
          { name: 'address', label: '주소', wide: true },
        ],
      });

      const church = R.form.create({
        onDirtyChange: onDirty,
        fields: [
          { name: 'position', label: '직분', type: 'datalist', options: options.positions },
          { name: 'district', label: '구역·부서', type: 'datalist', options: options.districts },
          { name: 'registered_on', label: '등록일', type: 'date' },
          { name: 'baptized_on', label: '세례일', type: 'date' },
          { name: 'faith_grade', label: '신급', type: 'datalist', options: ['원입', '학습', '세례', '입교'] },
          { name: 'status', label: '상태', type: 'select', options: statusOptions(options.statuses) },
        ],
      });

      const family = R.form.create({
        onDirtyChange: onDirty,
        fields: [
          {
            name: 'household_name',
            label: '세대',
            type: 'datalist',
            options: options.households,
            hint: '같은 이름을 적으면 같은 가정으로 묶입니다.',
          },
          { name: 'household_role', label: '가족 내 관계', placeholder: '가장 · 배우자 · 자녀' },
        ],
      });

      const memo = R.form.create({
        columns: 1,
        onDirtyChange: onDirty,
        fields: [
          {
            name: 'memo',
            label: '',
            type: 'textarea',
            rows: 4,
            wide: true,
            placeholder: '심방 때 참고할 내용을 적어 두세요.',
          },
        ],
      });

      return { basic, church, family, memo, all: [basic, church, family, memo] };
    }

    function renderDetail(detail) {
      currentDetail = detail;
      const member = detail.member;
      draft = !member.id;

      const saveButton = el('button.btn.btn-primary', { type: 'button', text: draft ? '등록' : '저장' });
      const revertButton = el('button.btn', { type: 'button', text: '되돌리기' });
      const deleteButton = el('button.btn.btn-danger', { type: 'button', text: '삭제' });
      const reason = el('div.action-reason');

      const forms = buildSections(refreshActions);

      function values() {
        return Object.assign({}, ...forms.all.map((form) => form.values()));
      }

      function isDirty() {
        return forms.all.some((form) => form.isDirty());
      }

      function markClean() {
        forms.all.forEach((form) => form.markClean());
        refreshActions();
      }

      function refreshActions() {
        const dirty = isDirty();
        const named = values().name.trim().length > 0;
        if (!named) {
          availability(saveButton, false, '이름을 입력해야 저장할 수 있습니다.', reason);
        } else if (draft) {
          availability(saveButton, true, '', reason);
        } else {
          availability(saveButton, dirty, '바뀐 내용이 없습니다.', reason);
        }
        availability(revertButton, dirty, '되돌릴 내용이 없습니다.');
        if (draft) {
          availability(deleteButton, false, '아직 등록하지 않은 성도입니다. 등록을 그만두려면 Esc 를 누르세요.');
        } else {
          const hasHistory = (detail.visits || []).length > 0 || detail.financeCount > 0;
          availability(deleteButton, !hasHistory, '심방이나 재정 기록이 있어 지울 수 없습니다. 상태를 이명이나 별세로 바꾸세요.');
        }
      }

      forms.all.forEach((form) => form.set(member));
      markClean();

      function revert() {
        forms.all.forEach((form) => form.reset());
        refreshActions();
      }

      saveButton.addEventListener('click', save);
      revertButton.addEventListener('click', revert);
      deleteButton.addEventListener('click', remove);

      let saving = false;

      async function save() {
        // 두 번 눌러도 한 번만 저장한다.
        if (saving) return;
        saving = true;
        saveButton.disabled = true;
        try {
          const payload = values();
          const saved = draft
            ? await api.members.create(payload)
            : await api.members.update(Object.assign({ id: member.id }, payload));
          feedback.toast(draft ? '등록했습니다.' : '저장했습니다.');
          draft = false;
          await loadOptions();
          await reload();
          view.select(saved.member.id, { silent: true });
          renderDetail(saved);
          context.refreshFileState();
        } catch (error) {
          feedback.failure(error);
        } finally {
          saving = false;
          refreshActions();
        }
      }

      async function remove() {
        const yes = await feedback.confirm({
          title: '성도를 삭제할까요?',
          message: `${member.name} 님의 교적이 지워집니다.\n이력에는 삭제한 사실이 남습니다.`,
          confirmLabel: '삭제',
          danger: true,
        });
        if (!yes) return;
        try {
          await api.members.remove({ id: member.id });
          feedback.toast('삭제했습니다.');
          currentDetail = null;
          await loadOptions();
          await reload();
          showEmpty();
          context.refreshFileState();
        } catch (error) {
          feedback.failure(error);
        }
      }

      view.showDetail(
        el('div.detail-scroll', {}, [
          el('div.detail-head', {}, [
            el('div', {}, [
              el('div.detail-title', { text: member.name || '새 성도' }),
              el('div.detail-subtitle', {
                text: draft
                  ? '아래 내용을 채우고 등록을 누르세요.'
                  : format.join([member.position, member.district, format.age(member.birth_date)]) || '기본 정보를 채워 주세요.',
              }),
            ]),
            member.id
              ? el(`span.badge.${STATUS_BADGE[member.status] || 'muted'}`, { text: member.status })
              : null,
          ]),

          el('div.section', {}, [el('div.section-title', { text: '기본 정보' }), forms.basic.el]),
          el('div.section', {}, [el('div.section-title', { text: '교회 정보' }), forms.church.el]),
          el('div.section', {}, [
            el('div.section-title', { text: '가족' }),
            forms.family.el,
            detail.family && detail.family.length
              ? el('div.family-chips.top-gap', {}, detail.family.map(familyChip))
              : el('div.field-hint.top-gap-sm', {}, [
                  member.household_name
                    ? '같은 세대에 속한 다른 성도가 아직 없습니다.'
                    : '세대 이름을 적으면 같은 가정의 성도가 여기에 함께 표시됩니다.',
                ]),
          ]),
          el('div.section', {}, [el('div.section-title', { text: '메모' }), forms.memo.el]),

          el('div.action-bar', {}, [saveButton, revertButton, reason, el('div.spacer'), deleteButton]),

          renderVisits(detail, refreshActions),
        ])
      );

      currentDetail.controls = { isDirty, revert };
      refreshActions();
    }

    function familyChip(person) {
      return el(
        'button.chip',
        { type: 'button', onclick: () => view.choose(person.id) },
        [el('span', { text: person.name }), person.household_role ? el('span.chip-role', { text: person.household_role }) : null]
      );
    }

    // ── 심방·돌봄 기록 ──────────────────────────────────

    function renderVisits(detail, onChange) {
      const member = detail.member;
      const addButton = el('button.btn.btn-sm', { type: 'button', text: '+ 기록 추가' });
      availability(
        addButton,
        Boolean(member.id),
        '성도를 먼저 등록하면 심방 기록을 남길 수 있습니다.'
      );
      addButton.addEventListener('click', async () => {
        const input = await visitDialog({ title: `${member.name} 님 심방·돌봄 기록` });
        if (!input) return;
        try {
          const rows = await api.visits.create(Object.assign({ member_id: member.id }, input));
          feedback.toast('기록을 남겼습니다.');
          detail.visits = rows;
          refreshVisitList();
          context.refreshFileState();
        } catch (error) {
          feedback.failure(error);
        }
      });

      const listWrap = el('div');

      function refreshVisitList() {
        const rows = detail.visits || [];
        R.dom.fill(
          listWrap,
          rows.length
            ? rows.map((row) => renderVisitRow(row, detail, refreshVisitList))
            : el('div.field-hint', { text: '아직 남긴 기록이 없습니다.' })
        );
        onChange();
      }

      refreshVisitList();

      return el('div.section', {}, [
        el('div.section-title.with-action', {}, [el('span', { text: '심방·돌봄 기록' }), addButton]),
        listWrap,
      ]);
    }

    function renderVisitRow(row, detail, refreshVisitList) {
      return el('div.record', {}, [
        el('div.record-head', {}, [
          el('span.record-date', { text: row.visited_on }),
          el('div.spacer'),
          el('button.btn.btn-quiet.btn-sm', {
            type: 'button',
            text: '수정',
            onclick: async () => {
              const input = await visitDialog({ title: '심방·돌봄 기록 수정', visited_on: row.visited_on, content: row.content });
              if (!input) return;
              try {
                detail.visits = await api.visits.update(Object.assign({ id: row.id }, input));
                feedback.toast('저장했습니다.');
                refreshVisitList();
              } catch (error) {
                feedback.failure(error);
              }
            },
          }),
          el('button.btn.btn-quiet.btn-sm', {
            type: 'button',
            text: '삭제',
            onclick: async () => {
              const yes = await feedback.confirm({
                title: '이 기록을 삭제할까요?',
                message: `${row.visited_on} 기록이 지워집니다.`,
                confirmLabel: '삭제',
                danger: true,
              });
              if (!yes) return;
              try {
                detail.visits = await api.visits.remove({ id: row.id });
                feedback.toast('삭제했습니다.');
                refreshVisitList();
              } catch (error) {
                feedback.failure(error);
              }
            },
          }),
        ]),
        el('div.record-body', { text: row.content || '(내용 없음)' }),
      ]);
    }

    // ── 흐름 ────────────────────────────────────────────

    async function openMember(id) {
      if (id === null) {
        showEmpty();
        return;
      }
      const isCurrent = view.claimDetail();
      try {
        draft = false;
        const detail = await api.members.detail({ id });
        if (!isCurrent()) return;
        renderDetail(detail);
      } catch (error) {
        if (!isCurrent()) return;
        feedback.failure(error);
        showEmpty();
      }
    }

    function startDraft() {
      draft = true;
      view.select(null, { silent: true });
      renderDetail({
        member: {
          id: null,
          name: '',
          birth_date: '',
          gender: '',
          phone: '',
          address: '',
          position: '',
          district: '',
          registered_on: format.today(),
          baptized_on: '',
          faith_grade: '',
          household_name: '',
          household_role: '',
          status: '재적',
          memo: '',
        },
        family: [],
        visits: [],
      });
      const nameInput = container.querySelector('.pane-detail input');
      if (nameInput) nameInput.focus();
    }

    // 첫 목록을 불러오는 사이에 사용자가 '새로 등록'을 눌렀을 수 있다.
    // reload 가 빈 상세로 되돌릴지 스스로 판단하므로 여기서 따로 지우지 않는다.
    // 다른 화면이 성도를 골라 이 화면을 열었으면, 목록을 불러온 뒤 그 성도를 연다.
    const target = context.target && context.target.memberId ? Number(context.target.memberId) : null;
    (async () => {
      try {
        await loadOptions();
        await reload();
        // 그사이 사용자가 새로 등록을 시작했거나 다른 성도를 골랐으면 그쪽을 둔다.
        if (target && !draft && view.selectedId === null) view.select(target);
      } catch (error) {
        feedback.failure(error);
      }
    })();

    return {
      focusSearch: () => view.focusSearch(),
      createNew: () => view.triggerCreate(),
      confirmLeave: view.confirmLeave,
      onEscape: () => {
        if (draft) {
          draft = false;
          showEmpty();
          return true;
        }
        if (hasUnsaved()) {
          currentDetail.controls.revert();
          return true;
        }
        return false;
      },
      destroy: () => view.destroy(),
    };
  }

  R.views = R.views || {};
  R.views.members = { title: '교적', requiresFile: true, mount };
})((window.Skywarden = window.Skywarden || {}));
