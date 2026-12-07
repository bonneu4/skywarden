'use strict';

// 데이터 파일 자체에 대한 메모. 교회 이름, 마지막으로 알린 파일 크기 등.

const { get, set, getNumber } = require('./keyValue').create('meta');

module.exports = { get, set, getNumber };
