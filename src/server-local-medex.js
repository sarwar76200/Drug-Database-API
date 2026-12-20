
// import "dotenv/config";
import express, { Router } from "express";
import cors from "cors";
import { parse } from "csv-parse/sync";
import fs from "fs/promises";
import path from "path";
import { marked } from "marked";
import TurndownService from 'turndown';
import crypto from "crypto";

const app = express();
const PORT = process.env.PORT || 3000;
const router = Router();

app.use(cors());
app.use(express.json());

// --------------------------------------------------
// Load data
// --------------------------------------------------


const medicinePath = path.join(process.cwd(), "data/medex", "medicine.csv");
const genericPath = path.join(process.cwd(), "data/medex", "generic.csv");
let drugs = [];
let generics = [];

const loadDrugs = async () => {
    try {
        const drugs_data = await fs.readFile(medicinePath, "utf-8");
        const generics_data = await fs.readFile(genericPath, "utf-8");
        drugs = parse(drugs_data, {
            columns: true,
            skip_empty_lines: true,
            cast: (value, context) => {
                if (context.column === "brand_id") return Number.parseInt(value);
                return value;
            }
        });
        generics = parse(generics_data, {
            columns: true,
            skip_empty_lines: true,
            cast: (value, context) => {
                if (context.column === "generic_id") return Number.parseInt(value);
                return value;
            }
        });

        console.log(`Loaded ${drugs.length} drugs and ${generics.length} generics`);
    } catch (error) {
        console.error("Failed to load drugs.csv:", error.message);
        process.exit(1);
    }
};


// --------------------------------------------------
// Helpers
// --------------------------------------------------

const getPagination = (query) => {
    const page = Math.max(parseInt(query.page) || 1, 1);

    const limit = Math.min(
        Math.max(parseInt(query.limit) || 20, 1),
        100
    );

    const skip = (page - 1) * limit;

    return {
        page,
        limit,
        skip
    };
};

const getPaginationMetadata = (page, limit, total) => {
    const totalPages = Math.ceil(total / limit);

    return {
        page,
        limit,
        total,
        total_pages: totalPages,
        has_next_page: page < totalPages,
        has_previous_page: page > 1
    };
};

const escapeRegex = (value) => {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// --------------------------------------------------
// API Key Authentication
// --------------------------------------------------

const API_KEYS = (process.env.API_KEYS || "")
    .split(",")
    .map(key => key.trim())
    .filter(Boolean);

if (API_KEYS.length === 0) {
    throw new Error("API_KEYS environment variable is not configured");
}

const authenticateApiKey = (req, res, next) => {
    const apiKey = req.headers["x-api-key"];

    if (!apiKey || typeof apiKey !== "string") {
        return res.status(401).json({
            error: "API key is required"
        });
    }

    const providedKey = Buffer.from(apiKey);

    const isValid = API_KEYS.some(key => {
        const storedKey = Buffer.from(key);

        return (
            providedKey.length === storedKey.length &&
            crypto.timingSafeEqual(providedKey, storedKey)
        );
    });

    if (!isValid) {
        return res.status(403).json({
            error: "Invalid API key"
        });
    }

    next();
};

// --------------------------------------------------
// API documentation
// --------------------------------------------------

router.get("/", async (req, res) => {
    try {
        const filePath = path.join(
            process.cwd(),
            "drug_api_reference_medex.md"
        );

        const markdown = await fs.readFile(filePath, "utf-8");
        const html = marked.parse(markdown);

        res.send(`
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">

                <title>Drug API Documentation</title>

                <style>
                    body {
                        font-family: Arial, sans-serif;
                        max-width: 1000px;
                        margin: 40px auto;
                        padding: 0 24px;
                        line-height: 1.6;
                        color: #24292f;
                    }

                    pre {
                        background: #f6f8fa;
                        padding: 16px;
                        border-radius: 8px;
                        overflow-x: auto;
                    }

                    code {
                        font-family: Consolas, monospace;
                    }

                    :not(pre) > code {
                        background: #f0f0f0;
                        padding: 3px 6px;
                        border-radius: 4px;
                    }

                    table {
                        border-collapse: collapse;
                        width: 100%;
                    }

                    th,
                    td {
                        border: 1px solid #ddd;
                        padding: 10px;
                        text-align: left;
                    }

                    th {
                        background: #f6f8fa;
                    }
                </style>
            </head>

            <body>
                ${html}
            </body>
            </html>
        `);
    } catch (error) {
        console.error(error);

        res.status(500).send(
            "Unable to load API documentation"
        );
    }
});

// --------------------------------------------------
// Health check
// --------------------------------------------------

router.get("/health", (req, res) => {
    res.status(200).json({
        status: "healthy",
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        services: {
            api: "healthy",
            data: "loaded"
        }
    });
});

function getUnitPrice(str) {
    const match = str.match(/৳\s*(\d+(?:,\d{3})*(?:\.\d+)?)/);
    if (!match) return 0.00;
    return parseFloat(match[1].replace(/,/g, ''));
}


router.use("/api", authenticateApiKey);

// --------------------------------------------------
// GET all drugs
// --------------------------------------------------

const nonexistent_drug = { error: "Drug not found" }
const nonexistent_generic = { error: "Generic not found" }

router.get("/api/drugs", (req, res) => {
    const { page, limit, skip } = getPagination(req.query);

    const total = drugs.length;

    const data = drugs.slice(
        skip,
        skip + limit
    ).map(drug => {
        const unit_price = getUnitPrice(drug?.package_container)
        return {
            ...drug,
            unit_price
        }
    })

    res.json({
        data,
        pagination: getPaginationMetadata(
            page,
            limit,
            total
        )
    });
});

// --------------------------------------------------
// Search drugs by brand name
// --------------------------------------------------

router.get("/api/drugs/search", (req, res) => {
    const { brand_name } = req.query;

    if (!brand_name) {
        return res.status(400).json({
            error: "brand_name query parameter is required"
        });
    }

    const searchTerm = brand_name.trim().toLowerCase();

    if (!searchTerm) {
        return res.status(400).json({
            error: "brand_name query parameter cannot be empty"
        });
    }

    const matchingDrugs = drugs
        .filter((drug) =>
            drug.brand_name?.toLowerCase().includes(searchTerm)
        )
        .sort((a, b) => {
            const aBrand = a.brand_name.toLowerCase();
            const bBrand = b.brand_name.toLowerCase();

            const aStartsWith = aBrand.startsWith(searchTerm);
            const bStartsWith = bBrand.startsWith(searchTerm);

            // Prefix matches first
            if (aStartsWith && !bStartsWith) return -1;
            if (!aStartsWith && bStartsWith) return 1;

            // Alphabetical order within each group
            return aBrand.localeCompare(bBrand);
        });

    const { page, limit, skip } = getPagination(req.query);

    const data = matchingDrugs.slice(
        skip,
        skip + limit
    ).map(drug => {
        const unit_price = getUnitPrice(drug?.package_container)
        return {
            ...drug,
            unit_price
        }
    })






    res.json({
        data,
        pagination: getPaginationMetadata(
            page,
            limit,
            matchingDrugs.length
        )
    });
});

// --------------------------------------------------
// GET alternatives by brand name
// --------------------------------------------------

router.get("/api/drugs/alternatives", (req, res) => {
    const { brand_name } = req.query;

    if (!brand_name) {
        return res.status(400).json({
            error: "brand_name query parameter is required"
        });
    }

    const searchTerm = brand_name.trim();

    const drugIndex = drugs.findIndex(
        (drug) =>
            drug.brand_name?.toLowerCase() ===
            searchTerm.toLowerCase()
    );

    if (drugIndex === -1) {
        return res.status(404).json({
            error: "Drug not found"
        });
    }

    const drug = drugs[drugIndex];

    const alternatives = drugs.filter(
        (item, index) =>
            index !== drugIndex &&
            item.generic_name?.toLowerCase() ===
            drug.generic_name?.toLowerCase()
    );



    const { page, limit, skip } = getPagination(
        req.query
    );

    const data = alternatives.slice(
        skip,
        skip + limit
    ).map(drug => {
        const unit_price = getUnitPrice(drug?.package_container)
        return {
            ...drug,
            unit_price
        }
    })

    res.json({
        drug: {
            ...drug,
            id: drugIndex
        },
        alternatives: data,
        pagination: getPaginationMetadata(
            page,
            limit,
            alternatives.length
        )
    });
});

// --------------------------------------------------
// GET drug by ID
// --------------------------------------------------

router.get("/api/drugs/:id", (req, res) => {
    const id = Number.parseInt(req.params.id)
    if (isNaN(id)) return res.status(404).json(nonexistent_drug);
    const drug = drugs.find(drug => drug.brand_id === id)
    if (!drug) return res.status(404).json(nonexistent_drug);

    const unit_price = getUnitPrice(drug?.package_container)
    res.json({ ...drug, unit_price });
});


const turndownService = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-'
});

const getMarkdown = (html_str) => {
    if (typeof html_str != "string") return html_str;
    return turndownService.turndown(html_str);
}

// --------------------------------------------------
// GET generic by ID
// --------------------------------------------------

router.get("/api/generics/:id", (req, res) => {
    const id = Number.parseInt(req.params.id);
    const { markdown } = req.query
    if (isNaN(id)) return res.status(404).json(nonexistent_generic);
    let generic = generics.find(drug => drug.generic_id === id)
    if (!generic) return res.status(404).json(nonexistent_generic);

    if (Number.parseInt(markdown || '0')) {
        generic = Object.fromEntries(Object.entries(generic).map(([key, value]) => [key, getMarkdown(value)]));
    }
    res.json(generic);
});


// --------------------------------------------------
// GET generic from brand id
// --------------------------------------------------

// router.get("/api/generics", (req, res) => {
//     const { brand_id } = req.query;
//     const { markdown } = req.query;

//     const drug = drugs.find(drug => drug.brand_id === Number.parseInt(brand_id || '-1'))
//     if (!drug) return res.status(404).json(nonexistent_drug);


//     let generic = generics.find(generic => generic.generic_name?.toLowerCase() === drug.generic_name?.toLowerCase())
//     if (!generic) return res.status(404).json(nonexistent_generic);

//     if (Number.parseInt(markdown || '0')) {
//         generic = Object.fromEntries(Object.entries(generic).map(([key, value]) => [key, getMarkdown(value)]));
//     }

//     res.json(generic);
// });

// --------------------------------------------------
// GET generic from generic name
// --------------------------------------------------

router.get("/api/generics", (req, res) => {
    const { generic_name } = req.query;
    const { markdown } = req.query;

    if (!generic_name) {
        return res.status(400).json({
            error: "generic_name query parameter is required"
        });
    }

    let generic = generics.find(generic => generic.generic_name?.toLowerCase() === generic_name.toLowerCase())
    if (!generic) return res.status(404).json(nonexistent_generic);

    if (Number.parseInt(markdown || '0')) {
        generic = Object.fromEntries(Object.entries(generic).map(([key, value]) => [key, getMarkdown(value)]));
    }

    res.json(generic);
});

// --------------------------------------------------
// GET alternatives by drug ID
// --------------------------------------------------

router.get("/api/drugs/:id/alternatives", (req, res) => {
    const id = Number.parseInt(req.params.id)
    const { strong_match } = req.query;

    if (isNaN(id)) return res.status(404).json(nonexistent_drug);
    const drug = drugs.find(drug => drug.brand_id === id)
    if (!drug) return res.status(404).json(nonexistent_drug);

    const alternatives = drugs.filter(item =>
        item.brand_id !== id &&
        item.generic_name?.toLowerCase() === drug.generic_name?.toLowerCase() &&
        (
            String(strong_match) !== "1" ||
            (
                item.dosage_form?.toLowerCase() === drug.dosage_form?.toLowerCase() &&
                item.strength?.toLowerCase() === drug.strength?.toLowerCase()
            )
        )
    );

    const { page, limit, skip } = getPagination(
        req.query
    );

    const data = alternatives.slice(
        skip,
        skip + limit
    ).map(drug => {
        const unit_price = getUnitPrice(drug?.package_container)
        return {
            ...drug,
            unit_price
        }
    })

    res.json({
        drug,
        alternatives: data,
        pagination: getPaginationMetadata(
            page,
            limit,
            alternatives.length
        )
    });
});

// app.use('/~drugdata/medex', router);
app.use('/', router);


// --------------------------------------------------
// Start server
// --------------------------------------------------

const startServer = async () => {
    await loadDrugs();

    app.listen(PORT, () => {
        console.log(
            `Server running on http://localhost:${PORT}`
        );
    });
};

startServer();