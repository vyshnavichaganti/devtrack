const mongoose = require('mongoose');

const counterSchema = new mongoose.Schema({
  _id: {
    type: String,
    required: true,
    trim: true,
  },
  seq: {
    type: Number,
    required: true,
    min: [0, 'Counter sequence cannot be negative'],
  },
});

const Counter = mongoose.model('Counter', counterSchema);

module.exports = Counter;
