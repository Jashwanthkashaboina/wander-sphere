const Joi = require('joi');

// Server-side validation schemas

module.exports.listingSchema = Joi.object({
    listing: Joi.object({
        title: Joi.string()
            .trim()
            .min(3)
            .max(100)
            .pattern(/^[A-Za-z0-9 .,'&()\-]+$/)
            .required(),

        description: Joi.string()
            .trim()
            .min(10)
            .max(2000)
            .required(),

        location: Joi.string()
            .trim()
            .min(2)
            .max(150)
            .pattern(/^[A-Za-z0-9 ,.'()\-]+$/)
            .required(),

        country: Joi.string()
            .trim()
            .min(2)
            .max(80)
            .pattern(/^[A-Za-z]+([ '-][A-Za-z]+)*$/)
            .required(),

        price: Joi.number()
            .required()
            .min(1)
            .max(10000000),

        image: Joi.string().allow("", null)
    }).required()
});


module.exports.reviewSchema = Joi.object({
    review: Joi.object({
        rating: Joi.number()
            .required()
            .min(1)
            .max(5),

        comment: Joi.string()
            .trim()
            .min(1)
            .required()
    }).required()
});
