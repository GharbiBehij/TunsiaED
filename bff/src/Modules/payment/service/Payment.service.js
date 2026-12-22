// src/Modules/payment/service/Payment.service.js
// Single-module operations only. Cross-module purchase flow is in CoursePurchase.orchestrator.js
import { paymentRepository } from '../repository/Payment.repository.js';
import { PaymentPermission } from './PaymentPermission.js';
import { PaymentMapper } from '../mapper/Payment.mapper.js';

export class PaymentService {
  _toModel(raw) {
    return raw ? PaymentMapper.toModel(raw.paymentId, raw) : null;
  }

  _toModels(rawList) {
    return rawList.map(raw => PaymentMapper.toModel(raw.paymentId, raw));
  }

  _toEntity(model) {
    return PaymentMapper.toEntity(model);
  }

  _toEntityUpdate(model) {
    return PaymentMapper.toEntityUpdate(model);
  }

  async createPayment(userId, paymentData) {
    const dataWithUser = { ...paymentData, userId };
    PaymentMapper.validateCreate(dataWithUser);
    const entity = PaymentMapper.toEntity(dataWithUser);
    const raw = await paymentRepository.createPayment(entity);
    return this._toModel(raw);
  }

  async createPaymentInternal(paymentData) {
    PaymentMapper.validateCreate(paymentData);
    const entity = PaymentMapper.toEntity(paymentData);
    const raw = await paymentRepository.createPayment(entity);
    return this._toModel(raw);
  }

  async updatePaymentInternal(paymentId, updateData) {
    const raw = await paymentRepository.updatePayment(paymentId, updateData);
    return this._toModel(raw);
  }

  async getPaymentById(paymentId) {
    const raw = await paymentRepository.findByPaymentId(paymentId);
    return this._toModel(raw);
  }

  async updatePayment(paymentId, user, updateData) {
    if (!PaymentPermission.update(user)) {
      throw new Error('Unauthorized');
    }
    const raw = await paymentRepository.updatePayment(paymentId, updateData);
    return this._toModel(raw);
  }

  async getUserPayments(userId) {
    const rawList = await paymentRepository.findPaymentsByUser(userId);
    return this._toModels(rawList);
  }

  async getCoursePayments(courseId) {
    const rawList = await paymentRepository.findPaymentsByCourse(courseId);
    return this._toModels(rawList);
  }

  async getPaymentsByStatus(status) {
    const rawList = await paymentRepository.findPaymentsByStatus(status);
    return this._toModels(rawList);
  }

  // Paymee webhook (legacy direct usage)
  async confirmPayment(paymentId, transactionId) {
    return await this.updatePayment(paymentId, { isAdmin: true }, {
      status: 'completed',
      transactionId,
    });
  }

  async getPaymentByIdInternal(paymentId) {
    const raw = await paymentRepository.findByPaymentId(paymentId);
    return this._toModel(raw);
  }

  // ====================================================================
  // PAYMEE INTEGRATION METHODS
  // ====================================================================




}

export const paymentService = new PaymentService();
