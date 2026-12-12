import mongoose from 'mongoose';

// Generates sequential numbers such as listing references (EH000001, EH000002, ...).
//
// Why not "find the highest reference and add 1"? Two requests arriving at the
// same moment would both read the same number and create duplicates. $inc inside
// findOneAndUpdate is atomic: MongoDB guarantees each caller gets a different value.
const counterSchema = new mongoose.Schema({
  _id: { type: String }, // counter name, e.g. 'property'
  seq: { type: Number, default: 0 },
});

const Counter = mongoose.model('Counter', counterSchema);

export async function nextSequence(name) {
  const counter = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }, // create the counter on first use
  );
  return counter.seq;
}

export default Counter;
